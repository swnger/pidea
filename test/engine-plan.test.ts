import assert from "node:assert/strict";
import { test } from "node:test";
import { applyLearnerAction, bundled, initial, nextRun, plan, today } from "../engine/index.ts";
import { rollDay } from "../engine/plan.ts";
import type { Enrollment, Settings } from "../engine/types.ts";

const now = Date.parse("2026-03-20T23:30:00Z");
const profile = initial("Europe/Berlin");
const settings = profile.settings;
const enrolled = bundled.reduce(
	(s, course) => applyLearnerAction(s, { kind: "enroll", course, target: 4 }, now),
	profile,
);
const oneDayMs = 86400000;

test("initial preferences are suggestions only; calendar date follows the learner", () => {
	assert.equal(settings.minutes, 5);
	assert.equal(settings.retention, 0.9);
	assert.equal(settings.enabled, false);
	assert.equal(today(settings, now), "2026-03-21");
	assert.equal(today({ ...settings, timeZone: "America/New_York" }, now), "2026-03-20");
	assert.equal(nextRun({ ...settings, days: [1] }, now), Date.parse("2026-03-23T07:00Z"));
	assert.equal(nextRun({ ...settings, days: [1] }, Date.parse("2026-03-23T07:00Z")), Date.parse("2026-03-30T06:00Z"));
});
test("shift a skipped time through a DST gap; never send twice during a fold", () => {
	const sunday = { ...settings, time: "02:30", days: [7] };
	assert.equal(nextRun(sunday, Date.parse("2026-03-28T00:00Z")), Date.parse("2026-03-29T01:30Z"));
	const first = nextRun(sunday, Date.parse("2026-10-24T00:00Z"));
	assert.equal(first, Date.parse("2026-10-25T00:30Z"));
	assert.equal(nextRun(sunday, first), Date.parse("2026-11-01T01:30Z"));
});
test("reject malformed settings on the server boundary", () => {
	const invalid: Partial<Settings>[] = [
		{ minutes: 0 },
		{ minutes: 1.5 },
		{ retention: 1 },
		{ retention: NaN },
		{ days: [] },
		{ days: [0] },
		{ days: [1, 1] },
		{ time: "8:00" },
		{ time: "24:00" },
		{ timeZone: "+02:00" },
		{ timeZone: "Invalid/Zone" },
	];
	for (const values of invalid)
		assert.throws(() => applyLearnerAction(profile, { kind: "settings", settings: { ...settings, ...values } }, now));
});

test("one daily budget, fair rotation of short slots, stop and explicit extension", () => {
	const short = { ...enrolled, settings: { ...settings, minutes: 1 } };
	const [first, second] = short.courses;
	assert.deepEqual(
		plan(short, now).map((a) => a.seconds),
		[60],
	);
	const progress = { level: 1, assessment: "First try.", misconception: "", at: now };
	const studied = {
		...short,
		courses: [{ ...first, skills: { [first.course.skills[0].id]: progress } }, second],
		spent: { [first.course.id]: 60 },
	};
	assert.deepEqual(plan(studied, now), []);
	assert.equal(plan(studied, now + oneDayMs)[0].course, second.course.id);
	const extended = applyLearnerAction(studied, { kind: "extend" }, now);
	assert.equal(plan(extended, now)[0].course, second.course.id);
	const stopped = applyLearnerAction(extended, { kind: "stop" }, now);
	assert.deepEqual(plan(stopped, now), []);
	const next = rollDay(stopped, now + oneDayMs * 8);
	assert.deepEqual(next.spent, {});
	assert.equal(next.extraSeconds, 0);
	assert.equal(next.stopped, false);
});

test("manual allocations reserve time for other courses; a pause releases that time", () => {
	const [a, b] = enrolled.courses;
	const courses = [
		{ ...a, minutes: 5 },
		{ ...b, minutes: 3 },
		{ ...b, course: { ...b.course, id: "third" }, minutes: 2 },
	];
	const state = {
		...enrolled,
		courses,
		settings: { ...settings, minutes: 10 },
		spent: { [a.course.id]: 300, [b.course.id]: 180 },
	};
	assert.deepEqual(
		plan(state, now).map((a) => [a.course, a.seconds]),
		[["third", 120]],
	);
	const paused = applyLearnerAction(
		state,
		{ kind: "course", course: "third", paused: true, minutes: 2, target: 4, focus: "" },
		now,
	);
	assert.ok(plan(paused, now).every((a) => a.course !== "third"));
	assert.throws(() => plan(paused, now, { course: "third" }));
	assert.throws(() => plan(paused, now, { course: a.course.id, skill: "unknown" }));
});
test("prioritize due recall, then misconceptions; cap long backlogs", () => {
	const [a, b] = enrolled.courses;
	const reviews = Object.fromEntries(
		b.course.skills.flatMap((s) =>
			s.concepts.map((c) => [c.id, { model: "test", due: now - oneDayMs * 80, card: "" }]),
		),
	);
	const weak = b.course.skills.at(-1)!;
	const scheduled: Enrollment = {
		...b,
		placement: -1,
		reviews,
		skills: { [weak.id]: { at: now, assessment: "Needs practice.", misconception: "Missing detail.", level: 2 } },
	};
	const state = { ...enrolled, courses: [a, scheduled] };
	assert.equal(plan(state, now)[0].skill, weak.id);
	assert.ok(plan(state, now).reduce((s, a) => s + a.seconds, 0) <= settings.minutes * 60);
	assert.deepEqual(plan(state, now, { reviewOnly: true, course: a.course.id }), []);
	assert.ok(plan(state, now, { reviewOnly: true }).every((a) => a.kind === "review"));
});
