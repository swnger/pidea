import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { Learner } from "./store.ts";

// Only legacy profiles use the current delivery target as their binding.
export function tutors(learner: Learner): { course: string; session: SessionId }[] {
	const { courses, tutors } = learner.state;
	if (tutors !== undefined) return tutors.map(({ course, session }) => ({ course, session: session as SessionId }));
	if (!learner.session) return [];
	return [{ course: courses.length === 1 ? courses[0].course.id : "", session: learner.session }];
}
