import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { Learner } from "./store.ts";

// Only legacy profiles use the current delivery target as their binding.
export function tutors(learner: Learner): { course: string; session: SessionId }[] {
	const { courses, tutors } = learner.state;
	if (tutors !== undefined) return tutors.map(({ course, session }) => ({ course, session: session as SessionId }));
	if (!learner.session) return [];
	return [{ course: courses.length === 1 ? courses[0].course.id : "", session: learner.session }];
}

// A legacy empty course key referred to the shared builder. Count it for
// index cleanup, but never let that chat claim one of the learner’s drafts.
export function sessionIds(learner: Learner): SessionId[] {
	const sessions = tutors(learner).map((item) => item.session);
	for (const draft of learner.state.drafts ?? []) if (draft.builder) sessions.push(draft.builder as SessionId);
	return sessions;
}

export function bindingFor(learner: Learner, session: SessionId) {
	const draft = learner.state.drafts.find((item) => item.builder === session);
	if (draft) return { kind: "builder" as const, draft };
	const tutor = tutors(learner).find((item) => item.course && item.session === session);
	return tutor ? { kind: "tutor" as const, course: tutor.course } : null;
}
