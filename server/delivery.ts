import {
	contribute,
	epochNow,
	type FacetHost,
	type PersonId,
	type PiRoamPrincipal,
	type SessionId,
	sleep,
	until,
	withAbortSignal,
	withCancel,
} from "@earendil-works/pi-roam/v1";
import { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { CheckIn } from "../contract.ts";
import type { CourseDraft } from "../engine/types.ts";
import { pideaPlugin } from "../plugin.ts";
import { assertTutor, type Root } from "./access.ts";
import { finishRequest, schedule } from "./learning.ts";
import { type Learner, Store } from "./store.ts";

const uncertain =
	"Could not confirm delivery. Check the tutor conversation. If needed, skip the question or reconnect your tutor.";

function instruction(learner: Learner, replacement: boolean) {
	if (learner.goal)
		return "Pidea · The learner requested a course. Read the goal with pidea__context, research it using your normal Roam tools, and draft a course for preview. If the goal is no longer active, do nothing.";
	const task =
		replacement && learner.state.pending?.question
			? "Resume by showing just the saved question."
			: `For activity ${learner.state.pending?.id}, save and ask one kind opening question, then wait. If the activity is no longer current or a question is already saved, do nothing.`;
	return `Pidea · Read the current Pidea context. ${task} Use only Pidea tools. Never grade an opening or continue automatically.`;
}

// Each follow-up carries its own immutable target. A later request cannot
// replace the goal of a draft that is still being researched.
export async function sendDraft(
	root: Root,
	person: PersonId,
	{ session, requestId, draft, goal }: { session: SessionId; requestId: string; draft: CourseDraft; goal: string },
) {
	await assertTutor(root, person, session);
	const control = await root.get(SessionControl, { session });
	const label = draft.course ? `Refine ${draft.course.title}` : `Draft: ${draft.goal.slice(0, 100)}`;
	await control.send(
		{
			text: `Pidea · Read this draft with pidea__context first. If unavailable, stop. Research the learner’s request and save the result with pidea__proposal for a new draft or pidea__patch for incremental changes. Learner request: ${JSON.stringify(goal)}`,
			author: { kind: "plugin", plugin: pideaPlugin.name, name: "Pidea" },
			entry: { kind: CheckIn.kind, data: { label } },
			requestId,
			whenBusy: "followUp",
		},
		root,
	);
}

// An accepted input isn't an answer. Confirm the final message separately without another model turn.
export async function deliver(root: Root, learner: Learner, replacement = false) {
	const { person, session, request } = learner;
	if (!session || !request) return;
	try {
		await assertTutor(root, person, session);
		const control = await root.get(SessionControl, { session });
		const fresh = await (await root.get(Store, {})).read({ person }, root);
		if (fresh?.request !== request || fresh.session !== session) return;
		const label = learner.goal
			? "Draft a course"
			: replacement
				? "Resume your lesson"
				: learner.scheduled
					? "Today’s check-in"
					: "Start a lesson";
		await control.send(
			{
				text: instruction(learner, replacement),
				author: { kind: "plugin", plugin: pideaPlugin.name, name: "Pidea" },
				entry: { kind: CheckIn.kind, data: { label } },
				requestId: request,
				whenBusy: "followUp",
			},
			root,
		);
	} catch {
		root.abortSignal?.throwIfAborted();
		await settle(root, learner, uncertain);
	}
}
async function settle(root: Root, learner: Learner, status: string) {
	const store = await root.get(Store, {});
	const latest = structuredClone(await store.read({ person: learner.person }, root)) as Learner | null;
	if (latest?.request !== learner.request) return;
	if (status === uncertain) latest.goal = "";
	finishRequest(latest, status);
	await store.save({ profile: latest }, root);
}
async function reconcile(root: Root, learner: Learner, now: number) {
	if (!learner.session) return;
	try {
		await assertTutor(root, learner.person, learner.session);
		const control = await root.get(SessionControl, { session: learner.session });
		const { state, answers } = await control.answer({ entries: 40 }, root);
		const question = learner.state.pending?.question;
		if (
			question &&
			answers.some(
				({ at, author, text }) =>
					at >= learner.requestedAtMs &&
					author?.kind === "plugin" &&
					author.plugin === pideaPlugin.name &&
					text.includes(question),
			)
		) {
			await settle(root, learner, "Question delivered.");
			return;
		}
		if (state === "working" && now - learner.requestedAtMs < 600_000) {
			learner.wakeAtMs = now + 30_000;
			await (await root.get(Store, {})).save({ profile: learner }, root);
			return;
		}
	} catch {
		root.abortSignal?.throwIfAborted();
	}
	await settle(root, learner, uncertain);
}

/** A due row is either a previous claim to reconcile or a new local-day decision. */
export async function runDue(root: Root, row: Learner, now: number) {
	if (!row.wakeAtMs || row.wakeAtMs > now) return;
	const learner = structuredClone(row);
	if (learner.request) return reconcile(root, learner, now);
	schedule(learner, now);
	const store = await root.get(Store, {});
	if (await store.save({ profile: learner }, root)) await deliver(root, learner);
}

export function serveDelivery(host: FacetHost<PiRoamPrincipal>) {
	contribute(host, pideaPlugin.id("delivery"), (self) => {
		const first = self.liveQuery(self.get(Store, {}).profiles.upcoming, {}, { first: 1 });
		const runtime = self.registry(ServerRuntime);
		self.onLive(async (ctx) => {
			for (;;) {
				const row = (await until(first, (result) => result.rows.length > 0, ctx)).rows[0] as Learner;
				const now = epochNow();
				if (row.wakeAtMs <= now) {
					// The persisted claim remains due for reconciliation even if send is interrupted.
					const deadline = AbortSignal.timeout(90_000);
					try {
						await runtime.value.host.root((root) => runDue(root, row, now), withAbortSignal(deadline, ctx));
					} catch (error) {
						if (!deadline.aborted) throw error;
					}
					continue;
				}
				const wait = withCancel(ctx);
				try {
					await Promise.race([
						sleep(Math.min(row.wakeAtMs - now, 60_000), wait.context),
						until(first, ({ rows }) => rows[0]?.wakeAtMs !== row.wakeAtMs, wait.context),
					]);
				} finally {
					wait.cancel();
				}
			}
		});
	});
}
