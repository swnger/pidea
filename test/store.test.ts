import assert from "node:assert/strict";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type PersonId, type SessionId } from "@earendil-works/pi-roam/v1";
import { owner, person, testServer } from "@earendil-works/pi-roam/v1/testing";
import { Profile } from "../contract.ts";
import { applyLearnerAction, applyTutorAction, bundled } from "../engine/index.ts";
import type { State } from "../engine/types.ts";
import { newLearner } from "../server/learning.ts";
import { tutors } from "../server/sessions.ts";
import { Store } from "../server/store.ts";

it("infers a legacy binding only for an unambiguous course without changing the learner", () => {
	const learner = newLearner("ann" as PersonId, "UTC");
	const session = "legacy" as SessionId;
	learner.session = session;
	delete learner.state.tutors;
	assert.deepEqual(tutors(learner), [{ course: "", session }]);
	for (const course of bundled.slice(0, 2)) {
		learner.state = applyLearnerAction(learner.state, { kind: "enroll", course, target: 4 }, Date.now());
		assert.deepEqual(tutors(learner), [{ course: course === bundled[0] ? course.id : "", session }]);
		assert.equal(learner.state.tutors, undefined);
	}
	learner.state.tutors = [];
	assert.deepEqual(tutors(learner), []);
});

it("claims bindings together, clears only one course’s attempts and releases all bindings on forget", async () => {
	const root = fileURLToPath(new URL("../", import.meta.url));
	const server = await testServer({ plugins: [root] }, context);
	try {
		const profile = newLearner((await owner(server, context)).person, "UTC");
		const other = newLearner((await person(server, { name: "Other" }, context)).person, "UTC");
		const a = { course: "a", session: "first" as SessionId };
		const b = { course: "b", session: "second" as SessionId };
		const draft = { course: "", session: "draft" as SessionId };
		const attempt = (course: string) => ({ id: course, at: 1, detail: { activity: { course } } });
		await server.host.root(async (ctx) => {
			const store = await ctx.get(Store, {});
			profile.session = a.session;
			delete profile.state.tutors;
			assert(await store.save({ profile, attempt: attempt("a") }, ctx));
			profile.revision++;
			profile.state.tutors = [a, b];
			assert(await store.save({ profile, attempt: attempt("b") }, ctx));
			profile.revision++;
			other.state.tutors = [draft, b];
			assert.equal(await store.save({ profile: other }, ctx), false);
			profile.session = b.session;
			profile.state.tutors = [b, draft];
			assert(await store.save({ profile, clearCourse: "a" }, ctx));
			profile.revision++;
			// Attempt IDs are unique per person, so only the cleared ID can be reused.
			assert.equal(await store.save({ profile, attempt: attempt("b") }, ctx), false);
			assert(await store.save({ profile, attempt: attempt("a") }, ctx));
			other.state.tutors = [a];
			assert(await store.save({ profile: other }, ctx));
			other.revision++;
			await store.forget({ person: profile.person }, ctx);
			other.state.tutors = [a, b, draft];
			assert(await store.save({ profile: other }, ctx));
		}, context);
	} finally {
		await server.close(context);
	}
});

it("keeps a legacy draft through an upgrade, another proposal and a server restart", async () => {
	const root = fileURLToPath(new URL("../", import.meta.url));
	let server = await testServer({ plugins: [root] }, context);
	try {
		const principal = await owner(server, context);
		const profile = newLearner(principal.person, "UTC");
		const { drafts, ...old } = profile.state;
		assert.deepEqual(drafts, []);
		await server.host.root(async (ctx) => {
			const store = await ctx.get(Store, {});
			assert.ok(await store.save({ profile: { ...profile, state: { ...old, draft: bundled[0] } } }, ctx));
			const upgraded = await store.read({ person: principal.person }, ctx);
			assert.ok(upgraded);
			const state = upgraded.state as State;
			assert.deepEqual(state.drafts[0].course, bundled[0]);
			const updated = applyTutorAction(state, { kind: "proposal", course: bundled[1] }, Date.now()).state;
			assert.ok(await store.save({ profile: { ...upgraded, state: updated } }, ctx));
		}, context);
		server = await server.restart(context);
		await server.host.root(
			async (ctx) => {
				const profile = await ctx.get(Profile, {});
				const state = profile.snapshot.value!.state as State;
				assert.deepEqual(
					state.drafts.map((item) => item.course),
					bundled,
				);
			},
			context,
			{ principal },
		);
	} finally {
		await server.close(context);
	}
});
