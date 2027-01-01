/// <reference lib="esnext.temporal" />
import type { Activity, Enrollment, Settings, State } from "./types.ts";
import { check, flag, integer } from "./validation.ts";

export function validateSettings(settings: Settings): Settings {
	const { minutes, time, timeZone, days, enabled, retention } = settings;
	check(typeof time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(time), "Choose a time in HH:mm format.");
	check(typeof timeZone === "string" && /^[a-zA-Z][\w+./-]{0,99}$/.test(timeZone), "Choose a named time zone.");
	try {
		new Intl.DateTimeFormat("en", { timeZone });
	} catch {
		throw new Error("Choose a valid time zone, such as Europe/Berlin.");
	}
	check(
		Array.isArray(days) && days.length > 0 && days.length <= 7 && new Set(days).size === days.length,
		"Choose one or more distinct weekdays.",
	);
	check(Number.isFinite(retention) && retention >= 0.7 && retention <= 0.99, "Choose desired recall from 70% to 99%.");
	return {
		minutes: integer(minutes, 1, 120),
		time,
		timeZone,
		days: days.map((day) => integer(day, 1, 7)),
		enabled: flag(enabled),
		retention,
	};
}

export function initial(timeZone: string): State {
	return {
		settings: validateSettings({
			minutes: 5,
			time: "08:00",
			timeZone,
			days: [1, 2, 3, 4, 5, 6, 7],
			enabled: false,
			retention: 0.9,
		}),
		courses: [],
		draft: null,
		pending: null,
		day: "",
		spent: {},
		stopped: false,
	};
}

/** Also runs on older web clients, where Temporal may not be available yet. */
export function today({ timeZone }: Settings, now: number): string {
	return new Intl.DateTimeFormat("sv-SE", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Server only. Calendar-day arithmetic keeps the local hour fixed. Temporal's compatible
 * disambiguation shifts gaps forward and chooses only the first occurrence in a fold. */
export function nextRun(settings: Settings, after: number): number {
	const { time, timeZone, days } = validateSettings(settings);
	const start = Temporal.Instant.fromEpochMilliseconds(after).toZonedDateTimeISO(timeZone).toPlainDate();
	const plainTime = Temporal.PlainTime.from(time);
	for (let offset = 0; offset <= 7; offset++) {
		const date = start.add({ days: offset });
		if (!days.includes(date.dayOfWeek)) continue;
		const at = date.toZonedDateTime({ timeZone, plainTime }).epochMilliseconds;
		if (at > after) return at;
	}
	throw new Error("No matching weekday found.");
}

export function rollDay(state: State, now: number): State {
	const day = today(state.settings, now);
	return state.day === day ? state : { ...state, day, spent: {}, extraSeconds: 0, stopped: false };
}

export type PlanOptions = { course?: string; skill?: string; reviewOnly?: boolean };
export function validateOptions(state: State, options: PlanOptions): void {
	if (options.reviewOnly !== undefined) flag(options.reviewOnly);
	if (options.course === undefined) {
		check(options.skill === undefined, "Choose a course before choosing a skill.");
		return;
	}
	const selected = state.courses.find(({ course }) => course.id === options.course);
	check(selected && !selected.paused, "Select an active course.");
	if (options.skill !== undefined)
		check(
			selected.course.skills.some((skill) => skill.id === options.skill),
			"Choose a skill in this course.",
		);
}

type Candidate = Omit<Activity, "seconds"> & { due: number; weak: boolean };
function candidates(enrollment: Enrollment, options: PlanOptions, now: number): Candidate[] {
	const { course, skills, placement, reviews, focus, target } = enrollment;
	const choices = course.skills.filter((skill) => !options.skill || skill.id === options.skill);
	const due: Candidate[] = [];
	for (const skill of choices) {
		for (const concept of skill.concepts) {
			const item = reviews[concept.id];
			if (item?.due <= now)
				due.push({
					course: course.id,
					skill: skill.id,
					concept: concept.id,
					kind: "review",
					due: item.due,
					weak: !!skills[skill.id]?.misconception,
				});
		}
	}
	if (options.reviewOnly || (placement < 0 && due.length)) return due.sort(comparePriority);

	// Placement deliberately samples across the map, including untested prerequisites.
	const ready = choices.filter((skill) =>
		skill.prerequisites.every((key) => (skills[key]?.level ?? -1) >= Math.min(2, target)),
	);
	const skill =
		placement >= 0
			? choices[placement % choices.length]
			: (choices.find((s) => s.id === (options.skill ?? focus)) ??
				ready.find((s) => skills[s.id]?.misconception) ??
				ready.find((s) => (skills[s.id]?.level ?? -1) < target) ??
				ready.toSorted((a, b) => (skills[a.id]?.at ?? 0) - (skills[b.id]?.at ?? 0))[0]);
	if (!skill) return [];
	const concept =
		skill.concepts.find((c) => !reviews[c.id]) ??
		skill.concepts.toSorted((a, b) => reviews[a.id].due - reviews[b.id].due)[0];
	const kind = placement >= 0 ? "placement" : skills[skill.id] || options.skill ? "practice" : "new";
	return [
		{
			course: course.id,
			skill: skill.id,
			concept: concept.id,
			kind,
			due: Infinity,
			weak: !!skills[skill.id]?.misconception,
		},
	];
}

function comparePriority(a: Candidate, b: Candidate): number {
	return Number(b.kind === "review") - Number(a.kind === "review") || Number(b.weak) - Number(a.weak) || a.due - b.due;
}

/** Return a short preview, not a queue. Re-plan after each answer using its actual assessment. */
export function plan(state: State, now: number, options: PlanOptions = {}): Activity[] {
	validateOptions(state, options);
	if (state.pending) {
		const { course, skill, concept, kind, seconds } = state.pending;
		return [{ course, skill, concept, kind, seconds }];
	}
	const { settings, spent, extraSeconds, stopped } = rollDay(state, now);
	if (stopped) return [];
	const budgetSeconds = settings.minutes * 60 + (extraSeconds ?? 0);
	let remainingSeconds = budgetSeconds - Object.values(spent).reduce((a, b) => a + b, 0);
	if (remainingSeconds < 60) return [];
	const active = state.courses.filter((enrollment) => !enrollment.paused);
	const automatic = active.filter((enrollment) => !enrollment.minutes).length;
	const reserved = active.reduce((sum, enrollment) => sum + enrollment.minutes, 0);
	const autoMinutes = automatic ? Math.max(1, (settings.minutes - reserved) / automatic) : 0;
	const weight = reserved + automatic * autoMinutes;
	const slots = active
		.filter((enrollment) => !options.course || enrollment.course.id === options.course)
		.map((enrollment) => ({
			activities: candidates(enrollment, options, now),
			lastAt: Math.max(0, ...Object.values(enrollment.skills).map((skill) => skill.at)),
			shareSeconds:
				Math.round((budgetSeconds * (enrollment.minutes || autoMinutes)) / weight) -
				(spent[enrollment.course.id] ?? 0),
		}))
		.filter((slot) => slot.activities.length && slot.shareSeconds > 0);
	// If there isn't a full minute per course, rotate the least recently visited in first.
	slots.sort(
		(a, b) =>
			(budgetSeconds < active.length * 60 ? a.lastAt - b.lastAt : 0) ||
			comparePriority(a.activities[0], b.activities[0]) ||
			a.lastAt - b.lastAt,
	);
	const preview: Activity[] = [];
	for (const slot of slots) {
		let availableSeconds = Math.min(remainingSeconds, Math.max(60, slot.shareSeconds));
		for (const { course, skill, concept, kind } of slot.activities) {
			if (availableSeconds < 60) break;
			const estimatedSeconds = kind === "review" ? 60 : kind === "placement" ? 90 : 150;
			const seconds = availableSeconds < estimatedSeconds + 60 ? availableSeconds : estimatedSeconds;
			preview.push({ course, skill, concept, kind, seconds });
			availableSeconds -= seconds;
			remainingSeconds -= seconds;
		}
	}
	return preview;
}
