import { requestLimit, validateCourse } from "./courses.ts";
import { applyChanges, findDraft, saveProposal } from "./drafts.ts";
import { rollDay, today, validateOptions, validateSettings } from "./plan.ts";
import { review } from "./review.ts";
import type { Action, Assessment, Enrollment, State, TutorAction } from "./types.ts";
import { check, flag, integer, text } from "./validation.ts";

export { bundled, validateCourse } from "./courses.ts";
export { initial, nextRun, plan, today } from "./plan.ts";

function enrolled(state: State, key: string): Enrollment {
	const enrollment = state.courses.find((e) => e.course.id === key);
	check(enrollment, "Choose a course in your library.");
	return enrollment;
}

function focus(enrollment: Enrollment, key: string): string {
	check(key === "" || enrollment.course.skills.some((s) => s.id === key), "Choose a skill in this course.");
	return key;
}

function replace(state: State, updated: Enrollment): State {
	return { ...state, courses: state.courses.map((e) => (e.course.id === updated.course.id ? updated : e)) };
}

export function applyLearnerAction(previous: State, action: Action, now: number): State {
	const state = rollDay(previous, now);
	switch (action.kind) {
		case "editCourse":
			enrolled(state, action.course);
			return state;
		case "applyChanges":
			return applyChanges(state, action.draftId);
		case "enrollDraft": {
			const draft = findDraft(state, action.draftId);
			check(!draft.editingCourseId, "Apply changes to your existing course instead.");
			check(draft.course, "Wait until the draft is ready to preview.");
			const enrolled = applyLearnerAction(
				state,
				{ kind: "enroll", course: draft.course, target: action.target },
				now,
			);
			return { ...enrolled, drafts: state.drafts.filter((item) => item !== draft) };
		}
		case "enroll": {
			const course = validateCourse(action.course);
			check(!state.courses.some((e) => e.course.id === course.id), "That course is already in your library.");
			const enrollment: Enrollment = {
				course,
				target: integer(action.target, 1, 5),
				minutes: 0,
				paused: false,
				focus: "",
				placement: 0,
				skills: {},
				reviews: {},
			};
			return { ...state, courses: [...state.courses, enrollment] };
		}
		case "settings": {
			const settings = validateSettings(action.settings);
			// Editing the time zone must not erase a stop request or buy an extra day of work.
			return { ...state, settings, day: today(settings, now) };
		}
		case "course": {
			const enrollment = enrolled(state, action.course);
			const updated = replace(state, {
				...enrollment,
				paused: flag(action.paused),
				minutes: integer(action.minutes, 0, 120),
				target: integer(action.target, 1, 5),
				focus: focus(enrollment, action.focus),
			});
			return action.paused && state.pending?.course === action.course ? { ...updated, pending: null } : updated;
		}
		case "skip":
			return { ...state, pending: null };
		case "stop":
			return { ...state, pending: null, stopped: true };
		case "extend":
			return { ...state, stopped: false, extraSeconds: (state.extraSeconds ?? 0) + state.settings.minutes * 60 };
		case "openBuilder":
			findDraft(state, action.draftId);
			return state;
		case "discard":
			findDraft(state, action.draftId);
			return { ...state, drafts: state.drafts.filter((item) => item.id !== action.draftId) };
		case "start":
			validateOptions(state, action);
			return state;
		case "draft":
			text(action.goal, requestLimit);
			return state;
		default:
			throw new Error("Unknown learning action.");
	}
}

function current(state: State, id: string) {
	const { pending } = state;
	check(pending && pending.id === id, "That activity is no longer pending.");
	return pending;
}

function assess(state: State, attempt: Assessment, now: number) {
	const activity = current(state, attempt.id);
	check(activity.question, "Save the question before assessing it.");
	const enrollment = enrolled(state, activity.course);
	const { skills, reviews, placement } = enrollment;
	const previous = skills[activity.skill];
	const progress = {
		level: attempt.level === null ? (previous?.level ?? null) : integer(attempt.level, 0, 5),
		assessment: text(attempt.assessment, 1000),
		misconception: text(attempt.misconception, 500, true),
		at: now,
	};
	text(attempt.help, 500, true);
	const done = flag(attempt.placementDone);
	const count = placement + 1;
	const result = review(reviews[activity.concept], attempt.rating, state.settings.retention, now);
	const updated = replace(state, {
		...enrollment,
		placement: activity.kind !== "placement" ? placement : count >= 5 || (count >= 3 && done) ? -1 : count,
		focus: focus(enrollment, attempt.focus),
		skills: { ...skills, [activity.skill]: progress },
		reviews: result ? { ...reviews, [activity.concept]: result.item } : reviews,
	});
	const spent = { ...state.spent, [activity.course]: (state.spent[activity.course] ?? 0) + activity.seconds };
	return { state: { ...updated, pending: null, spent }, log: result?.log };
}

/** An assessment changes mastery only by tutor judgment. FSRS receives only the recall rating. */
export function applyTutorAction(previous: State, action: TutorAction, now: number): { state: State; log?: string } {
	const state = rollDay(previous, now);
	switch (action.kind) {
		case "question": {
			const activity = current(state, action.id);
			const pending = { ...activity, question: text(action.question, 2000), help: text(action.help, 500, true) };
			return { state: { ...state, pending } };
		}
		case "assess":
			return assess(state, action.attempt, now);
		case "proposal":
			return { state: saveProposal(state, action.course, action.draftId) };
		case "pause":
			return { state: { ...state, settings: { ...state.settings, enabled: !flag(action.paused) } } };
		case "stop":
		case "skip":
		case "extend":
			return { state: applyLearnerAction(state, action, now) };
		default:
			throw new Error("Unknown tutor action.");
	}
}
