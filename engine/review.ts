import {
	dateChrono,
	defineScheduler,
	FSRSVersion,
	Rating,
	schedulerDesiredRetentionMiddleware,
	schedulerLearningStepsMiddleware,
	schedulerMaximumIntervalMiddleware,
	schedulerMonotonicIntervalMiddleware,
	schedulerScheduledDaysMiddleware,
	schedulerStatsMiddleware,
} from "ts-fsrs";
import { FSRS7Model, migrateFSRS7Parameters } from "ts-fsrs/models/fsrs-7";
import type { Assessment, Review } from "./types.ts";
import { check } from "./validation.ts";

// A synchronous, deterministic FSRS-7 scheduler. No fuzz or minute-scale learning steps:
// the planner chooses a useful exchange on a study day, not one notification per card.
const definition = defineScheduler({ model: FSRS7Model, chrono: dateChrono }).use(
	schedulerDesiredRetentionMiddleware,
	schedulerStatsMiddleware,
	schedulerScheduledDaysMiddleware,
	schedulerLearningStepsMiddleware,
	schedulerMaximumIntervalMiddleware,
	schedulerMonotonicIntervalMiddleware,
);
const model = `FSRS-7 / ts-fsrs ${FSRSVersion} / daily-v1`;
const grades = { Again: Rating.Again, Hard: Rating.Hard, Good: Rating.Good, Easy: Rating.Easy } as const;

export function review(previous: Review | undefined, rating: Assessment["rating"], retention: number, nowMs: number) {
	if (rating === "Ungraded") return;
	check(typeof rating === "string" && Object.hasOwn(grades, rating), "Choose Again, Hard, Good, Easy or Ungraded.");
	check(!previous || previous.model === model, "Review history needs a model migration.");
	const scheduler = definition.create({
		config: {
			desiredRetention: retention,
			weights: migrateFSRS7Parameters(),
			fractionalDays: true,
			enableShortTerm: true,
			learningSteps: ["1d"],
			relearningSteps: ["1d"],
			allowModelOverride: false,
			maximumInterval: 36500,
		},
	});
	const now = new Date(nowMs);
	const card = previous
		? JSON.parse(previous.card, (key, value) =>
				value !== null && (key === "dueAt" || key === "lastReviewAt") ? new Date(value) : value,
			)
		: scheduler.newCard({ now });
	const result = scheduler.review({ now, card, grade: grades[rating] });
	const item: Review = { model, due: result.card.dueAt.getTime(), card: JSON.stringify(result.card) };
	return { item, log: JSON.stringify({ model, retention, ...result }) };
}
