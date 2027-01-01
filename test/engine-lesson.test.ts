import assert from "node:assert/strict";
import { test } from "node:test";
import { applyLearnerAction, applyTutorAction, bundled, initial, plan } from "../engine/index.ts";
import { review } from "../engine/review.ts";
import type { Assessment, State, TutorAction } from "../engine/types.ts";

const now = Date.parse("2026-06-02T18:00Z");
const oneDayMs = 86400000;
const assessment: Assessment = {
	id: "a",
	level: 3,
	rating: "Good",
	assessment: "Explained the idea.",
	misconception: "",
	help: "",
	placementDone: false,
	focus: "",
};
function ask(state: State, at: number, id: string) {
	const pending = { ...plan(state, at)[0], id, question: "", help: "" };
	return applyTutorAction(
		{ ...state, pending },
		{ kind: "question", id, question: "What do you expect?", help: "" },
		at,
	).state;
}

for (const course of bundled)
	test(`${course.title}: proposal, placement, restart, later review and lapse`, () => {
		const draft = applyTutorAction(initial("UTC"), { kind: "proposal", course }, now).state;
		assert.equal(draft.courses.length, 0);
		assert.deepEqual(draft.drafts[0].course, course);
		let state = applyLearnerAction(draft, { kind: "enrollDraft", draftId: course.id, target: 4 }, now);
		assert.deepEqual(state.drafts, []);
		assert.throws(() =>
			applyLearnerAction(state, { kind: "enroll", course: { ...course, revision: 2 }, target: 4 }, now),
		);
		const first = plan(state, now)[0];
		for (let index = 0; index < 3; index++) {
			assert.equal(plan(state, now)[0].kind, "placement");
			const id = String(index);
			const request = ask(state, now, id);
			const saved = structuredClone(request);
			const action: TutorAction = {
				kind: "assess",
				attempt: { ...assessment, id, rating: index === 0 ? "Good" : "Ungraded", placementDone: true },
			};
			const result = applyTutorAction(request, action, now);
			assert.deepEqual(request, saved);
			assert.equal(result.state.pending, null);
			assert.throws(() => applyTutorAction(result.state, action, now));
			assert.equal(!!result.log, index === 0);
			state = result.state;
		}
		assert.equal(state.courses[0].placement, -1);
		assert.equal(state.spent[course.id], 300);
		assert.deepEqual(plan(state, now), []);
		const restored: State = JSON.parse(JSON.stringify(state));
		const due = restored.courses[0].reviews[first.concept].due;
		assert.deepEqual(plan(restored, due - 1, { reviewOnly: true }), []);
		const [activity] = plan(restored, due);
		assert.equal(activity.kind, "review");
		assert.equal(activity.concept, first.concept);
		const late = due + 180 * oneDayMs;
		const lapse = applyTutorAction(
			ask(restored, late, "a"),
			{ kind: "assess", attempt: { ...assessment, rating: "Again", level: null } },
			late,
		);
		const updated = lapse.state.courses[0];
		assert.equal(updated.skills[first.skill].level, 3);
		const card = JSON.parse(updated.reviews[first.concept].card);
		assert.equal(card.lapses, 1);
		assert.equal(card.reps, 2);
		assert.equal(card.lastReviewAt, new Date(late).toISOString());
		assert.deepEqual(JSON.parse(lapse.log ?? "").card, card);
	});

test("waiting costs nothing; follow-up, skip and stop do not create failed reviews", () => {
	const state = applyLearnerAction(initial("UTC"), { kind: "enroll", course: bundled[0], target: 4 }, now);
	const waiting = ask(state, now, "a");
	const later = now + 7 * oneDayMs;
	assert.deepEqual(plan(waiting, later), plan(state, now));
	const followup = applyTutorAction(
		waiting,
		{ kind: "question", id: "a", question: "What if it takes longer?", help: "Timing hint" },
		later,
	).state;
	assert.equal(followup.pending?.id, "a");
	assert.deepEqual(followup.spent, {});
	assert.equal(followup.pending?.help, "Timing hint");
	for (const kind of ["stop", "skip"] as const) {
		const result = applyTutorAction(followup, { kind }, later).state;
		assert.equal(result.pending, null);
		assert.equal(result.stopped, kind === "stop");
		assert.deepEqual(result.courses[0].reviews, {});
	}
});

test("reject stale, malformed or out-of-course assessments", () => {
	const state = ask(
		applyLearnerAction(initial("UTC"), { kind: "enroll", course: bundled[0], target: 4 }, now),
		now,
		"a",
	);
	for (const patch of [
		{ id: "b" },
		{ level: 6 },
		{ focus: "missing" },
		{ assessment: "" },
		{ rating: "toString" },
		{ rating: 1 },
	]) {
		assert.throws(() =>
			applyTutorAction(state, { kind: "assess", attempt: { ...assessment, ...patch } as Assessment }, now),
		);
	}
});

test("FSRS-7 ratings and desired recall influence timing; ungraded is a no-op", () => {
	const dates = (["Again", "Hard", "Good", "Easy"] as const).map((r) => review(undefined, r, 0.9, now)!.item.due);
	assert.ok(dates[0] > now && dates[0] < dates[1] && dates[1] < dates[2] && dates[2] < dates[3]);
	const item = review(undefined, "Good", 0.95, now)!.item;
	assert.ok(item.due < dates[2]);
	assert.equal(review(item, "Ungraded", 0.95, item.due), undefined);
	assert.match(item.model, /FSRS-7/);
	assert.throws(() => review({ ...item, model: "other" }, "Good", 0.95, item.due));
});

test("revisions, enrollment and discard affect only the selected draft", () => {
	const [first, second] = bundled;
	const a = applyTutorAction(initial("UTC"), { kind: "proposal", course: first }, now).state;
	const b = applyTutorAction(a, { kind: "proposal", course: second }, now).state;
	assert.throws(() => applyTutorAction(b, { kind: "proposal", course: first }, now));
	const update = { kind: "proposal" as const, draftId: first.id, course: { ...first, title: "Refined" } };
	const revised = applyTutorAction(b, update, now).state;
	assert.equal(revised.drafts[0].course?.title, "Refined");
	assert.equal(b.drafts[0].course?.title, first.title);
	const enrolled = applyLearnerAction(revised, { kind: "enrollDraft", draftId: second.id, target: 4 }, now);
	assert.equal(enrolled.courses[0].course.title, second.title);
	assert.deepEqual(enrolled.drafts, [revised.drafts[0]]);
	const discarded = applyLearnerAction(enrolled, { kind: "discard", draftId: first.id }, now);
	assert.deepEqual(discarded.drafts, []);
	assert.throws(() => applyTutorAction(discarded, update, now));
});
