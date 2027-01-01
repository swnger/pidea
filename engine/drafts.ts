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
	if (previous?.editingCourseId) {
		check(course.id === previous.editingCourseId, "Keep the enrolled course ID when editing.");
		check(previous.course, "The editing draft has no curriculum.");
		course.revision = previous.course.revision;
	} else {
		check(
			!state.courses.some((item) => item.course.id === course.id),
			"Choose a course ID that is not already enrolled.",
		);
		check(
			!state.drafts.some((item) => item !== previous && item.course?.id === course.id),
			"This course ID is taken. Choose a new course ID.",
		);
	}
	if (!previous) {
		const draft = startDraft(state, course.id, course.goals[0]);
		return { ...state, drafts: [...state.drafts, { ...draft, course }] };
	}
	return { ...state, drafts: state.drafts.map((item) => (item === previous ? { ...item, course } : item)) };
}

/** An edit holds curriculum only. Progress keeps changing on the live enrollment. */
export function editCourse(state: State, courseId: string, id: string): State {
	const enrollment = state.courses.find((item) => item.course.id === courseId);
	check(enrollment, "Choose a course in your library.");
	check(!state.drafts.some((draft) => draft.editingCourseId === courseId), "Open this course’s existing draft.");
	const course = structuredClone(enrollment.course);
	const draft = startDraft(state, id, course.goals[0]);
	return { ...state, drafts: [...state.drafts, { ...draft, course, editingCourseId: courseId }] };
}

export function applyChanges(state: State, draftId: string): State {
	const draft = findDraft(state, draftId);
	const { editingCourseId, course } = draft;
	check(
		editingCourseId && course && course.id === editingCourseId,
		"Choose an unpublished edit to an existing course.",
	);
	const live = state.courses.find((item) => item.course.id === editingCourseId);
	check(live, "This course is no longer enrolled.");
	check(state.pending?.course !== editingCourseId, "Finish or skip this course’s question before applying changes.");
	// Keep the latest evidence and FSRS cards by identity, not title or position.
	const skills = new Set(course.skills.map((skill) => skill.id));
	const concepts = new Set(course.skills.flatMap((skill) => skill.concepts.map((concept) => concept.id)));
	const updated = {
		...live,
		course,
		focus: skills.has(live.focus) ? live.focus : "",
		skills: Object.fromEntries(Object.entries(live.skills).filter(([id]) => skills.has(id))),
		reviews: Object.fromEntries(Object.entries(live.reviews).filter(([id]) => concepts.has(id))),
	};
	return {
		...state,
		courses: state.courses.map((item) => (item === live ? updated : item)),
		drafts: state.drafts.filter((item) => item !== draft),
	};
}
