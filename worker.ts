import { contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import { conversationKey, inputAuthor } from "@earendil-works/pi-roam/v1/harness";
import { type ConversationId, defineExtension, hook, section, ToolTask } from "@earendil-works/pi-roam/v1/worker";
import { HarnessPlugins, SessionSettings } from "@earendil-works/pi-roam/v1/worker/harness";
import { Tutor } from "./contract.ts";
import { pideaPlugin } from "./plugin.ts";
import { builderPolicy, teachingPolicy } from "./tutor/policy.ts";
import { tutorTools } from "./tutor/tools.ts";

export default defineFacet((host) => {
	contribute(host, pideaPlugin.id("teaching"), (self) => {
		const { bound, learner, builder } = self.get(Tutor, {});
		const settings = self.registry(SessionSettings);
		const isTutor = (conversation: ConversationId) => {
			const current = settings.value;
			return (
				bound.value && current?.known === true && !current.ended && current.main === conversationKey(conversation)
			);
		};
		// The builder is an ordinary interactive Roam session. It adds curriculum
		// tools, not a second permission manager or a separate web client.
		const designer = defineExtension({
			name: pideaPlugin.id("designing"),
			sections: [section("pidea", ({ conversationId }) => (isTutor(conversationId) ? builderPolicy : undefined))],
			tools: tutorTools(isTutor, "builder"),
		});
		const tutor = defineExtension({
			name: pideaPlugin.id("tutoring"),
			sections: [section("pidea", ({ conversationId }) => (isTutor(conversationId) ? teachingPolicy : undefined))],
			tools: tutorTools(isTutor, "tutor"),
			// This conversation is only for learning. A scheduled input may prepare a
			// question, but cannot assess, extend, or change preferences.
			hooks: [
				hook(ToolTask, {
					async beforeTool(call, api, ctx) {
						if (!isTutor(api.conversationId)) return;
						if (!call.name.startsWith("pidea__"))
							return { block: "Use only Pidea tools in the dedicated tutor." };
						const recent = await api.entries({ order: "descending" }, 40, undefined, ctx);
						const sender = recent.items.map(inputAuthor).find((author) => author !== undefined);
						if (sender?.kind === "person" && sender.person === learner.value) return;
						if (
							sender?.kind === "plugin" &&
							sender.plugin === pideaPlugin.name &&
							["pidea__context", "pidea__question"].includes(call.name)
						)
							return;
						return { block: "Wait for the learner before taking that action." };
					},
				}),
			],
		});
		// Withhold the entire extension from unbound sessions. The server still checks every call,
		// including a call already in flight when the learner changes tutor sessions.
		const extensions = self.writable<readonly (typeof tutor)[]>([]);
		self.contribute(HarnessPlugins, extensions);
		const role = self.derive([bound, builder], ([active, designing]) =>
			active ? (designing ? "builder" : "tutor") : null,
		);
		self.on(role, ({ value }) => {
			extensions.set(value ? [value === "builder" ? designer : tutor] : []);
		});
	});
});
