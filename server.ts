import {
	allow,
	constant,
	contribute,
	defineFacet,
	deny,
	epochNow,
	forbidden,
	invalid,
	isChordError,
	type JsonValue,
	type PersonId,
	type SessionId,
} from "@earendil-works/pi-roam/v1";
import { PersonsRemoved, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { Profile, Tutor } from "./contract.ts";
import { rollDay } from "./engine/plan.ts";
import { pideaPlugin } from "./plugin.ts";
import { assertTutor, type Root } from "./server/access.ts";
import { deliver, serveDelivery } from "./server/delivery.ts";
import { bind, change, newLearner, respond } from "./server/learning.ts";
import { type Learner, Store, serveStore } from "./server/store.ts";
import { teachingContext } from "./tutor/context.ts";

function stale() {
	return invalid("args", "Your learning plan just changed. Please check the latest version.");
}
function validate<T>(fn: () => T): T {
	try {
		return fn();
	} catch (error) {
		if (isChordError(error)) throw error;
		throw invalid("args", error instanceof Error ? error.message : "Invalid learning request.");
	}
}

async function editProfile(
	root: Root,
	person: PersonId,
	revision: number,
	timeZone: string,
	edit: { session: SessionId } | { action: string },
) {
	const store = await root.get(Store, {});
	const learner =
		(structuredClone(await store.read({ person }, root)) as Learner | null) ?? newLearner(person, timeZone);
	if (revision !== learner.revision) throw stale();
	const previous = learner.request;
	if ("session" in edit) {
		const { session } = edit;
		await assertTutor(root, person, session);
		bind(learner, session, epochNow());
	} else {
		const { action } = edit;
		validate(() => change(learner, JSON.parse(action), epochNow()));
		if (learner.state.settings.enabled && learner.session) await assertTutor(root, person, learner.session);
	}
	if (!(await store.save({ profile: learner }, root))) throw stale();
	if (learner.request && learner.request !== previous) await deliver(root, learner, "session" in edit);
	return null;
}
async function tutorCall(root: Root, session: SessionId, person: PersonId | undefined, action?: string) {
	if (!person) throw forbidden("Not a Pidea tutor.");
	const store = await root.get(Store, {});
	const learner = structuredClone(await store.read({ person }, root)) as Learner | null;
	if (learner?.session !== session) throw forbidden("Not a Pidea tutor.");
	await assertTutor(root, person, session);
	const now = epochNow();
	if (action !== undefined) {
		const attempt = validate(() => respond(learner, JSON.parse(action), now));
		if (!(await store.save({ profile: learner, ...(attempt ? { attempt } : {}) }, root))) throw stale();
	}
	const state = rollDay(learner.state, now);
	return JSON.stringify(teachingContext({ state, goal: learner.goal }));
}

export default defineFacet((host) => {
	serveStore(host);
	serveDelivery(host);
	contribute(host, pideaPlugin.id("cleanup"), (self) => {
		const runtime = self.registry(ServerRuntime);
		self.contribute(PersonsRemoved, async (people, ctx) =>
			runtime.value.host.root(async (root) => {
				const store = await root.get(Store, {});
				for (const person of people) await store.forget({ person }, root);
			}, ctx),
		);
	});
	host.serve(
		Profile,
		(_, __, { person }, scope) => {
			const runtime = scope.registry(ServerRuntime);
			const row = scope.liveQuery(scope.get(Store, {}).profiles.one, { person }, { first: 1 });
			return {
				snapshot: scope.derive([row], ([{ rows }]) => {
					const current = rows[0];
					if (!current) return null;
					const { state, status, next, revision, session } = current;
					return { state: state as JsonValue, status, next, revision, session };
				}),
				bind: ({ session, revision, timeZone }, ctx) =>
					runtime.value.host.root((root) => editProfile(root, person, revision, timeZone, { session }), ctx),
				change: ({ action, timeZone, revision }, ctx) =>
					runtime.value.host.root((root) => editProfile(root, person, revision, timeZone, { action }), ctx),
			};
		},
		{
			admit: (_, principal) =>
				constant(
					principal.kind === "person"
						? allow({ person: principal.person })
						: deny("A personal learning profile requires sign-in."),
				),
		},
	);
	host.serve(
		Tutor,
		(_, __, { session }, scope) => {
			const runtime = scope.registry(ServerRuntime);
			const row = scope.liveQuery(scope.get(Store, {}).bindings.one, { session }, { first: 1 });
			return {
				learner: scope.derive([row], ([{ rows }]) => rows[0]?.person ?? null),
				bound: scope.derive([row], ([{ rows }]) => rows.length === 1),
				context: (ctx) =>
					runtime.value.host.root((root) => tutorCall(root, session, row.value.rows[0]?.person), ctx),
				submit: ({ action }, ctx) =>
					runtime.value.host.root((root) => tutorCall(root, session, row.value.rows[0]?.person, action), ctx),
			};
		},
		{
			admit: (_, principal) =>
				constant(
					principal.kind === "worker"
						? allow({ session: principal.session })
						: deny("Only tutor sessions can call tutor tools."),
				),
		},
	);
});
