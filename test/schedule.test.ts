import assert from "node:assert/strict";
import { it } from "node:test";
import type { PersonId, SessionId } from "@earendil-works/pi-roam/v1";
import { bundled } from "../engine/courses.ts";
import { bind, change, finishRequest, newLearner, resetCourse, respond, schedule } from "../server/learning.ts";

const monday = Date.parse("2026-03-02T08:00Z");
const dayMs = 86_400_000;
function setup() {
	const learner = newLearner("ann" as PersonId, "UTC");
	change(learner, { kind: "enroll", course: bundled[0], target: 4 }, monday - 1);
	bind(learner, "tutor" as SessionId, monday - 1, bundled[0].id);
	change(
		learner,
		{ kind: "settings", settings: { ...learner.state.settings, enabled: true, days: [1, 2, 3, 4, 5] } },
		monday - 1,
	);
	return learner;
}

it("after downtime waits for today’s time, never delivers on a rest day or replays missed work", () => {
	const learner = setup();
	schedule(learner, monday + 6 * dayMs);
	assert.equal(learner.request, "");
	assert.equal(learner.next, monday + 7 * dayMs);
	schedule(learner, monday + 14 * dayMs - 1);
	assert.equal(learner.request, "");
	schedule(learner, monday + 14 * dayMs);
	const claim = learner.request;
	assert.ok(claim);
	schedule(learner, monday + 14 * dayMs + 1);
	assert.equal(learner.request, claim);
	const id = learner.state.pending!.id;
	respond(learner, { kind: "question", id, question: "Why?", help: "" }, monday + 14 * dayMs + 2, bundled[0].id);
	finishRequest(learner, "Delivered");
	schedule(learner, monday + 28 * dayMs);
	assert.equal(learner.request, "");
	assert.equal(learner.state.pending?.id, id);
	assert.deepEqual(learner.state.courses[0].reviews, {});
});

it("pause invalidates queued work, not an already asked question; replacement requires new consent", () => {
	const learner = setup();
	schedule(learner, monday);
	const id = learner.state.pending!.id;
	respond(learner, { kind: "pause", paused: true }, monday, bundled[0].id);
	assert.equal(learner.wakeAtMs, 0);
	assert.throws(() => respond(learner, { kind: "question", id, question: "Why?", help: "" }, monday, bundled[0].id));
	respond(learner, { kind: "pause", paused: false }, monday, bundled[0].id);
	schedule(learner, monday + dayMs);
	const pending = learner.state.pending!;
	respond(learner, { kind: "question", id: pending.id, question: "Why?", help: "" }, monday + dayMs, bundled[0].id);
	bind(learner, "replacement" as SessionId, monday + dayMs, bundled[0].id);
	assert.equal(learner.state.pending?.question, "Why?");
	assert.equal(learner.next, 0);
	assert.throws(() => respond(learner, { kind: "pause", paused: false }, monday + dayMs, bundled[0].id));
});

it("an edit cannot create another proactive lesson after a skip, manual session or stop", () => {
	for (const kind of ["skip", "stop"] as const) {
		const learner = setup();
		change(learner, { kind: "start" }, monday);
		change(learner, { kind }, monday);
		change(learner, { kind: "settings", settings: { ...learner.state.settings, time: "09:00" } }, monday);
		schedule(learner, monday + 3_600_000);
		assert.equal(learner.request, "");
		assert.equal(learner.state.pending, null);
	}
});

it("never wakes a model for a paused course or a completed budget", () => {
	const learner = setup();
	change(learner, { kind: "course", course: bundled[0].id, target: 4, paused: true, focus: "", minutes: 0 }, monday);
	schedule(learner, monday);
	assert.equal(learner.request, "");
	change(
		learner,
		{ kind: "course", course: bundled[0].id, target: 4, paused: false, focus: "", minutes: 0 },
		monday + dayMs,
	);
	learner.state.spent = { [bundled[0].id]: 300 };
	schedule(learner, monday + dayMs);
	assert.equal(learner.request, "");
});

it("routes the opening to the planned course, preserves it across unrelated resets and cancels it on restart", () => {
	const learner = setup();
	const [first, second] = bundled;
	change(learner, { kind: "enroll", course: second, target: 4 }, monday - 1);
	bind(learner, "second" as SessionId, monday - 1, second.id);
	change(learner, { kind: "course", course: second.id, paused: true, target: 4, minutes: 3, focus: "" }, monday - 1);
	schedule(learner, monday);
	assert.equal(learner.session, "tutor");
	const opening = learner.request;
	assert.ok(opening);
	resetCourse(learner, second.id, "fresh-second" as SessionId);
	assert.equal(learner.request, opening);
	assert.equal(learner.session, "tutor");
	assert.equal(learner.state.courses[1].minutes, 3);
	assert.equal(learner.state.courses[1].paused, true);
	resetCourse(learner, first.id, "fresh-first" as SessionId);
	assert.equal(learner.request, "");
	assert.equal(learner.state.pending, null);
	assert.equal(learner.state.settings.enabled, true);
	schedule(learner, monday + dayMs);
	assert.equal(learner.session, "fresh-first");
	assert.ok(learner.request);
	resetCourse(learner, first.id, null);
	resetCourse(learner, second.id, null);
	assert.equal(learner.wakeAtMs, 0);
	assert.equal(learner.state.settings.enabled, false);
});

it("queues multiple builder goals independently of the current scheduled lesson", () => {
	const learner = setup();
	bind(learner, "builder" as SessionId, monday - 1, "");
	schedule(learner, monday);
	const { request, session } = learner;
	const a = change(learner, { kind: "draft", goal: "Learn music" }, monday);
	const b = change(learner, { kind: "draft", goal: "Learn drawing" }, monday);
	assert.ok(a && b);
	assert.notEqual(a.draft.id, b.draft.id);
	assert.equal(a.session, "builder");
	respond(learner, { kind: "proposal", draftId: b.draft.id, course: { ...bundled[1], id: "drawing" } }, monday, "");
	assert.equal(learner.state.drafts[0].course, null);
	assert.equal(learner.state.drafts[1].course?.id, "drawing");
	change(learner, { kind: "discard", draftId: a.draft.id }, monday);
	assert.equal(learner.state.drafts.length, 1);
	assert.equal(learner.request, request);
	assert.equal(learner.session, session);
	assert.equal(learner.state.pending?.course, bundled[0].id);
});
