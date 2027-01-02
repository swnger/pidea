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
import { patchDraft, saveProposal } from "./engine/drafts.ts";
import { rollDay } from "./engine/plan.ts";
import type { State } from "./engine/types.ts";
import { pideaPlugin } from "./plugin.ts";
import { assertTutor, type Root } from "./server/access.ts";
import { deliver, sendDraft, serveDelivery } from "./server/delivery.ts";
import { bind, change, newLearner, resetCourse, respond } from "./server/learning.ts";
import { projectFor } from "./server/projects.ts";
import { bindingFor, tutors } from "./server/sessions.ts";
import { type Learner, Store, serveStore } from "./server/store.ts";
import { readSkills, teachingContext } from "./tutor/context.ts";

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
	edit:
		| { course: string; replacement: SessionId | null }
		| { course: string; session: SessionId }
		| { action: string; created?: SessionId },
) {
	const store = await root.get(Store, {});
	const learner =
		(structuredClone(await store.read({ person }, root)) as Learner | null) ?? newLearner(person, timeZone);
	if (revision !== learner.revision) throw stale();
	const previous = learner.request;
	let draftRequest: ReturnType<typeof change>;
	if ("replacement" in edit) {
		if (edit.replacement) await assertTutor(root, person, edit.replacement);
		resetCourse(learner, edit.course, edit.replacement);
	} else if ("session" in edit) {
		const { session } = edit;
		await assertTutor(root, person, session);
		bind(learner, session, epochNow(), edit.course);
	} else {
		const action = validate(() => JSON.parse(edit.action));
		if (edit.created) await assertTutor(root, person, edit.created);
		draftRequest = validate(() => change(learner, action, epochNow(), edit.created));
		if (learner.state.settings.enabled && action.kind === "settings") {
			for (const { session, course } of tutors(learner))
				if (learner.state.courses.some((item) => item.course.id === course && !item.paused))
					await assertTutor(root, person, session);
		}
	}
	if (!(await store.save({ profile: learner, ...("replacement" in edit ? { clearCourse: edit.course } : {}) }, root)))
		throw stale();
	if (draftRequest) await sendDraft(root, person, draftRequest);
	if (learner.request && learner.request !== previous) await deliver(root, learner, "session" in edit);
	return null;
}
async function tutorCall(root: Root, session: SessionId, person: PersonId | undefined, action?: string) {
	if (!person) throw forbidden("Not a Pidea tutor.");
	const store = await root.get(Store, {});
	await assertTutor(root, person, session);
	const submitted = action === undefined ? undefined : validate(() => JSON.parse(action));
	// Independent builders can finish at the same time. Retry a proposal
	// against the latest profile only while its own draft remains unchanged.
	let original: string | undefined;
	for (let retry = 0; retry < 3; retry++) {
		const learner = structuredClone(await store.read({ person }, root)) as Learner | null;
		const binding = learner && bindingFor(learner, session);
		if (!learner || !binding) throw forbidden("Not a Pidea tutor.");
		if (binding.kind === "builder") {
			const { id, goal, course, editingCourseId } = binding.draft;
			if (action === undefined) {
				const full = JSON.stringify({ goal, course, editingCourseId });
				if (!course || full.length <= 32_000) return full;
				const branches = new Map<string, number>();
				for (const { branch = "" } of course.skills) branches.set(branch, (branches.get(branch) ?? 0) + 1);
				return JSON.stringify({
					goal,
					editingCourseId,
					course: {
						id: course.id,
						title: course.title,
						goals: course.goals,
						branches: Object.fromEntries(branches),
					},
					summaryOnly: true,
				});
			}
			if (submitted?.draftId !== undefined && submitted.draftId !== id)
				throw forbidden("A builder can only revise its own draft.");
			if (submitted?.kind === "read_skills") {
				const { branch, skillId, offset = 0 } = submitted;
				if (!Number.isSafeInteger(offset) || offset < 0) throw invalid("args", "Invalid page offset.");
				const matches = (course?.skills ?? []).filter(
					(skill) =>
						(branch === undefined || (skill.branch ?? "") === branch) &&
						(skillId === undefined || skill.id === skillId),
				);
				const skills = matches.slice(offset, offset + 10);
				return JSON.stringify({
					skills,
					nextOffset: offset + skills.length < matches.length ? offset + skills.length : null,
				});
			}
			if (submitted?.kind !== "proposal" && submitted?.kind !== "patch")
				throw forbidden("A builder can only revise its own draft.");
			const fingerprint = JSON.stringify(binding.draft);
			if (original !== undefined && original !== fingerprint) throw stale();
			original = fingerprint;
			learner.state = validate(() =>
				submitted.kind === "patch"
					? patchDraft(learner.state, id, submitted.patch)
					: saveProposal(learner.state, submitted.course, id),
			);
			if (await store.save({ profile: learner }, root)) return JSON.stringify({ saved: true });
			continue;
		}
		if (submitted?.kind === "read_skills") {
			const enrollment = learner.state.courses.find((item) => item.course.id === binding.course);
			if (!enrollment) throw forbidden("Open an enrolled course.");
			return JSON.stringify(validate(() => readSkills(enrollment, submitted)));
		}
		const now = epochNow();
		if (action !== undefined) {
			const attempt = validate(() => respond(learner, submitted, now, binding.course));
			if (!(await store.save({ profile: learner, ...(attempt ? { attempt } : {}) }, root))) throw stale();
		}
		const state = rollDay(learner.state, now);
		const scoped = {
			...state,
			courses: state.courses.filter((item) => item.course.id === binding.course),
			pending: state.pending?.course === binding.course ? state.pending : null,
		};
		return JSON.stringify(teachingContext({ state: scoped }));
	}
	throw stale();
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
				...projectFor(person, runtime.value.home),
				snapshot: scope.derive([row], ([{ rows }]) => {
					const current = rows[0];
					if (!current) return null;
					const { state, status, next, revision, session } = current;
					return {
						state: {
							...(state as State),
							tutors: tutors(current as Learner).filter((item) => item.course),
						} as unknown as JsonValue,
						status,
						next,
						revision,
						session,
					};
				}),
				resetCourse: ({ course, replacement, revision }, ctx) =>
					runtime.value.host.root(
						(root) => editProfile(root, person, revision, "UTC", { course, replacement }),
						ctx,
					),
				bind: ({ course, session, revision, timeZone }, ctx) =>
					runtime.value.host.root(
						(root) => editProfile(root, person, revision, timeZone, { course, session }),
						ctx,
					),
				change: ({ action, timeZone, revision, created }, ctx) =>
					runtime.value.host.root(
						(root) => editProfile(root, person, revision, timeZone, { action, created }),
						ctx,
					),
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
			const store = scope.get(Store, {});
			const row = scope.liveQuery(store.bindings.one, { session }, { first: 1 });
			const owners = scope.derive([row], ([{ rows }]) => ({ people: rows.map((binding) => binding.person) }));
			const profiles = scope.liveQuery(store.profiles.forTutor, owners, { first: 1 });
			const role = scope.derive([row, profiles], ([bindings, { rows }]) => {
				const profile = rows[0];
				return profile && profile.person === bindings.rows[0]?.person
					? (bindingFor(profile as Learner, session)?.kind ?? null)
					: null;
			});
			return {
				builder: scope.derive([role], ([value]) => value === "builder"),
				learner: scope.derive([row], ([{ rows }]) => rows[0]?.person ?? null),
				bound: scope.derive([role], ([value]) => value !== null),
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
