import type { State } from "../engine/types.ts";

// Keep the learning map, but send only the assigned concept in detail. Scheduling internals,
// including potentially large serialized FSRS cards, aren't evidence for the tutor to grade.
export function teachingContext({ state, goal }: { state: State; goal?: string }) {
	const { pending, settings, courses, stopped, spent, day, extraSeconds = 0 } = state;
	const spentSeconds = Object.values(spent).reduce((total, seconds) => total + seconds, 0);
	return {
		goal,
		pending,
		settings,
		day,
		stopped,
		remainingSeconds: Math.max(0, settings.minutes * 60 + extraSeconds - spentSeconds),
		courses: courses.map(({ course, target, placement, focus, paused, skills, reviews }) => ({
			id: course.id,
			title: course.title,
			goals: course.goals,
			target,
			placement,
			focus,
			paused,
			skills: course.skills.map(({ id, title, concepts }) => ({
				id,
				title,
				progress: skills[id] ?? null,
				concept:
					pending?.course === course.id && pending.skill === id
						? concepts.find(({ id }) => id === pending.concept)
						: undefined,
			})),
			dueAtEpochMs: Object.fromEntries(Object.entries(reviews).map(([id, review]) => [id, review.due])),
		})),
	};
}
