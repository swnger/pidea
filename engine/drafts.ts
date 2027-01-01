import { validateCourse } from "./courses.ts";
import type { Course, CourseDraft, State } from "./types.ts";
import { check, text } from "./validation.ts";

// Upgrade the original single draft on read, without rewriting profiles at startup.
export function withDrafts(saved: State | (Omit<State, "drafts"> & { draft: Course | null })): State {
	if ("drafts" in saved) return saved;
	const { draft, ...state } = saved;
	return { ...state, drafts: draft ? [{ id: draft.id, goal: draft.goals[0], course: draft }] : [] };
}

export function findDraft(state: State, id: string) {
	const draft = state.drafts.find((item) => item.id === id);
	check(draft, "This draft is no longer available. Check Courses.");
	return draft;
}

export function startDraft(state: State, id: string, goal: string): CourseDraft {
	check(!state.drafts.some((item) => item.id === id), "This draft already exists.");
	return { id, goal: text(goal, 2000), course: null };
}

export function saveProposal(state: State, proposal: Course, draftId?: string): State {
	const course = validateCourse(proposal);
	const previous = draftId === undefined ? undefined : findDraft(state, draftId);
	check(
		!state.courses.some((item) => item.course.id === course.id),
		"Choose a course ID that is not already enrolled.",
	);
	check(
		!state.drafts.some((item) => item !== previous && item.course?.id === course.id),
		"This course ID is taken. Provide the draftId to revise that draft or use a new course ID.",
	);
	if (!previous) {
		const draft = startDraft(state, course.id, course.goals[0]);
		return { ...state, drafts: [...state.drafts, { ...draft, course }] };
	}
	return { ...state, drafts: state.drafts.map((item) => (item === previous ? { ...item, course } : item)) };
}
