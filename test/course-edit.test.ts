import assert from "node:assert/strict";
import { it } from "node:test";
import type { PersonId, SessionId } from "@earendil-works/pi-roam/v1";
import { patchDraft, saveProposal } from "../engine/drafts.ts";
import { bundled } from "../engine/index.ts";
import { bind, change, newLearner, resetCourse, respond, schedule } from "../server/learning.ts";
import { bindingFor } from "../server/sessions.ts";

const now = Date.parse("2026-03-02T08:00Z");
const original = bundled[0];
const course = original.id;
const builder = "builder" as SessionId;
const tutor = "tutor" as SessionId;
function editing() {
	const learner = newLearner("ann" as PersonId, "UTC");
	change(learner, { kind: "enroll", course: original, target: 4 }, now - 1);
	bind(learner, tutor, now - 1, course);
	change(learner, { kind: "settings", settings: { ...learner.state.settings, enabled: true } }, now - 1);
	change(learner, { kind: "editCourse", course }, now - 1, builder);
	return learner;
}

it("applies an unpublished curriculum to the latest learner progress, not the snapshot at edit time", () => {
	const learner = editing();
	const [draft] = learner.state.drafts;
	const live = learner.state.courses[0];
	assert.notEqual(draft.course, live.course);
	assert.deepEqual(draft.course, live.course);
	assert.equal(draft.editingCourseId, course);
	const [first, removed] = original.skills;
	const revised = {
		...original,
		title: "Reliable systems",
		skills: [
			{
				id: "backups",
				title: "Backup strategy",
				prerequisites: [],
				concepts: [{ id: "recovery-time", objective: "Choose a recovery time." }],
			},
			{
				...first,
				title: "Data replication",
				concepts: [first.concepts[0], { id: "replica-cost", objective: "Estimate the cost of a new replica." }],
			},
		],
	};
	learner.state = saveProposal(learner.state, revised, draft.id);
	assert.deepEqual(learner.state.courses[0].course, original);
	schedule(learner, now);
	assert.equal(learner.session, tutor);
	assert.ok(learner.request);
	const apply = { kind: "applyChanges" as const, draftId: draft.id };
	assert.throws(() => change(learner, apply, now), /Finish or skip/);
	for (const skill of [first, removed]) {
		if (!learner.state.pending) respond(learner, { kind: "continue" }, now, course);
		const pending = learner.state.pending!;
		assert.equal(pending.skill, skill.id);
		respond(learner, { kind: "question", id: pending.id, question: "Why?", help: "" }, now, course);
		respond(
			learner,
			{
				kind: "assess",
				attempt: {
					id: pending.id,
					rating: "Good",
					level: 4,
					assessment: "Independent",
					misconception: "",
					help: "",
					placementDone: false,
					focus: removed.id,
				},
			},
			now,
			course,
		);
	}
	const before = structuredClone(learner);
	const saved = before.state.courses[0];
	assert.equal(Object.keys(saved.reviews).length, 2);
	change(learner, apply, now);
	const edited = learner.state.courses[0];
	assert.deepEqual(edited.course, revised);
	assert.deepEqual(edited.skills, { [first.id]: saved.skills[first.id] });
	const retained = first.concepts[0].id;
	assert.deepEqual(edited.reviews, { [retained]: saved.reviews[retained] });
	assert.equal(edited.focus, "");
	assert.equal(edited.placement, 2);
	assert.equal(learner.state.drafts.length, 0);
	assert.deepEqual(learner.state.spent, before.state.spent);
	assert.equal(learner.next, before.next);
	assert.equal(learner.consent, true);
	assert.equal(bindingFor(learner, tutor)?.kind, "tutor");
	assert.equal(bindingFor(learner, builder), null);
});

it("keeps just one edit, protects the course ID and discards without disturbing a pending lesson", () => {
	const learner = editing();
	const [draft] = learner.state.drafts;
	assert.throws(
		() => change(learner, { kind: "editCourse", course }, now, "duplicate" as SessionId),
		/existing draft/,
	);
	assert.throws(() => saveProposal(learner.state, bundled[1], draft.id), /course ID/);
	assert.throws(
		() => change(learner, { kind: "enrollDraft", draftId: draft.id, target: 4 }, now, "wrong" as SessionId),
		/Apply changes/,
	);
	schedule(learner, now);
	const before = structuredClone(learner);
	change(learner, { kind: "discard", draftId: draft.id }, now);
	assert.deepEqual(learner, { ...before, state: { ...before.state, drafts: [] } });
	assert.throws(() => saveProposal(learner.state, original, draft.id), /no longer available/);
});

it("keeps edits on restart, drops them on deletion, and leaves unrelated drafts intact", () => {
	const learner = editing();
	change(learner, { kind: "draft", goal: "Learn Spanish" }, now, "another-builder" as SessionId);
	const drafts = structuredClone(learner.state.drafts);
	resetCourse(learner, course, "new-tutor" as SessionId);
	assert.deepEqual(learner.state.drafts, drafts);
	resetCourse(learner, course, null);
	assert.deepEqual(learner.state.drafts, [drafts[1]]);
	assert.equal(bindingFor(learner, builder), null);
});

it("validates incremental edits as one graph without mutating unrelated skills or live progress", () => {
	const { state } = editing();
	const { id } = state.drafts[0];
	const first = original.skills[0];
	const extra = {
		...first,
		id: "extra",
		branch: "Extra",
		prerequisites: [first.id],
		concepts: [{ id: "extra-concept", objective: "Test" }],
	};
	const next = patchDraft(state, id, { skills: [extra] });
	assert.throws(() => patchDraft(next, id, { remove: [first.id] }), /Missing prerequisite/);
	assert.throws(() => patchDraft(next, id, { skills: [extra, extra] }), /only once/);
	assert.throws(() => patchDraft(next, id, { skills: [{ ...first, prerequisites: [extra.id] }] }), /cycle/);
	const renamed = { ...first, title: "Renamed" };
	const revised = patchDraft(next, id, { title: "Updated", skills: [renamed], remove: [extra.id] });
	assert.deepEqual(revised.drafts[0].course, {
		...original,
		title: "Updated",
		skills: [renamed, ...original.skills.slice(1)],
	});
	assert.deepEqual(revised.courses, state.courses);
	assert.deepEqual(next.drafts[0].course?.skills.at(-1), extra);
});
