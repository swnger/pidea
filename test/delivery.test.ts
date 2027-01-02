import assert from "node:assert/strict";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type SessionId, sessionOf, sleep, until } from "@earendil-works/pi-roam/v1";
import type { ModelId } from "@earendil-works/pi-roam/v1/providers";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	owner,
	person,
	TEST_MODEL_PROVIDER,
	type TestServer,
	testModelProvider,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { Profile, Tutor } from "../contract.ts";
import { bundled } from "../engine/courses.ts";
import type { State } from "../engine/types.ts";
import { type Learner, Store } from "../server/store.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const question = "Why might a successful write be missing when you refresh?";

async function privateSessions(current: () => TestServer, script: string[]) {
	const server = current();
	const principal = await owner(server, context);
	const key = { person: principal.person };
	const pi = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
	const provider = await testModelProvider(server, { workspace: pi, by: principal, script }, context);
	return () =>
		current().host.root(
			async (ctx) =>
				sessionOf(
					(
						await makeWorkspace(
							await ctx.get(Things, {}),
							SessionWorkspace,
							{
								workspace: pi,
								name: "Tutor",
								by: { kind: "person", ...key },
								input: {
									shared: false,
									location: null,
									model: { provider, model: "faux-1" as ModelId, thinking: "off" },
								},
							},
							ctx,
						)
					).workspace,
				),
			context,
		);
}

it("delivers once to a private native conversation, isolates profiles and survives a server restart", async () => {
	let server = await testServer({ plugins: [root, TEST_MODEL_PROVIDER] }, context);
	try {
		const principal = await owner(server, context);
		const other = await person(server, { name: "Another learner" }, context);
		const key = { person: principal.person };
		const create = await privateSessions(() => server, [question]);
		const session = await create();
		const timeZone = "UTC";
		await server.host.root(
			async (ctx) => {
				const profile = await ctx.get(Profile, {});

				const action = JSON.stringify({ kind: "enroll", course: bundled[0], target: 4 });
				await profile.change({ action, timeZone, revision: 0 }, ctx);
				await profile.bind({ course: bundled[0].id, session, timeZone, revision: 1 }, ctx);
				await assert.rejects(profile.change({ action, timeZone, revision: 1 }, ctx));
				await assert.rejects(ctx.get(Tutor, {}));
			},
			context,
			{ principal },
		);
		await server.host.root(
			async (ctx) => {
				const profile = await ctx.get(Profile, {});
				assert.equal(profile.snapshot.value, null);
				await assert.rejects(profile.bind({ course: "", session, timeZone, revision: 0 }, ctx));
			},
			context,
			{ principal: other },
		);
		await server.host.root(async (ctx) => {
			const store = await ctx.get(Store, {});
			const row = structuredClone(await store.read(key, ctx)) as Learner;
			// Simulate a missed midnight on this disposable server, with no external model or live Pi.
			row.state.settings.time = "00:00";
			row.state.settings.enabled = true;
			row.consent = true;
			row.next = row.wakeAtMs = Date.now() - 1;
			assert.equal(await store.save({ profile: row }, ctx), true);
			assert.equal(await store.save({ profile: row }, ctx), false);
		}, context);
		const pending = await server.host.root(
			async (ctx) => {
				const profile = await ctx.get(Profile, {});
				const snapshot = await until(
					profile.snapshot,
					(snapshot) => !!(snapshot?.state as State)?.pending,
					within("delivery claim", ctx),
				);
				return (snapshot?.state as State).pending;
			},
			context,
			{ principal },
		);
		assert.ok(pending);
		await server.host.root(async (ctx) => {
			const control = await ctx.get(SessionControl, { session });
			const timeout = within("question in private conversation", ctx);
			for (;;) {
				const { answers } = await control.answer({ entries: 20 }, timeout);
				if (answers.length) {
					assert.deepEqual(
						answers.map((answer) => answer.text),
						[question],
					);
					assert.equal(answers[0].author?.kind, "plugin");
					break;
				}
				await sleep(100, timeout);
			}
		}, context);
		const asWorker = { principal: { kind: "worker" as const, session } };
		const submit = (action: unknown) =>
			server.host.root(
				async (ctx) => {
					const tutor = await ctx.get(Tutor, {});
					await until(tutor.bound, (v) => v, within("binding", ctx));
					return tutor.submit({ action: JSON.stringify(action) }, ctx);
				},
				context,
				asWorker,
			);
		await submit({ kind: "question", id: pending.id, question, help: "" });
		server = await server.restart(context);
		const grade = {
			kind: "assess",
			attempt: {
				id: pending.id,
				rating: "Good",
				assessment: "Explained lag independently.",
				level: 4,
				misconception: "",
				help: "",
				focus: "",
				placementDone: false,
			},
		};
		await submit(grade);
		await assert.rejects(submit(grade));
		const replacement = await create();
		await server.host.root(
			async (ctx) => {
				const profile = await ctx.get(Profile, {});
				const snapshot = profile.snapshot.value;
				assert.ok(snapshot);
				const state = snapshot.state as State;
				assert.equal(state.pending, null);
				assert.equal(state.courses[0].skills[pending.skill].level, 4);
				assert.ok(state.courses[0].reviews[pending.concept].due > Date.now());
				await profile.bind(
					{ course: bundled[0].id, session: replacement, timeZone, revision: snapshot.revision },
					ctx,
				);
				await until(
					profile.snapshot,
					(value) => value?.session === replacement && value.next === 0,
					within("replacement", ctx),
				);
			},
			context,
			{ principal },
		);
		await server.host.root(
			async (ctx) => {
				const tutor = await ctx.get(Tutor, {});
				assert.equal(tutor.bound.value, false);
				await assert.rejects(tutor.context(ctx));
			},
			context,
			asWorker,
		);
		// A second enrollment must not acquire the first tutor or its progress.
		const second = await create();
		const fresh = await create();
		const snapshot = async () =>
			server.host.root(async (ctx) => (await ctx.get(Profile, {})).snapshot.value!, context, { principal });
		const revision = (await snapshot()).revision;
		await server.host.root(
			async (ctx) => {
				const profile = await ctx.get(Profile, {});
				const course = bundled[1];
				await profile.change(
					{ action: JSON.stringify({ kind: "enroll", course, target: 4 }), revision, timeZone },
					ctx,
				);
				await assert.rejects(
					profile.bind({ course: course.id, session: replacement, timeZone, revision: revision + 1 }, ctx),
				);
				await profile.bind({ course: course.id, session: second, timeZone, revision: revision + 1 }, ctx);
			},
			context,
			{ principal },
		);
		const call = (session: SessionId, action?: unknown) =>
			server.host.root(
				async (ctx) => {
					const tutor = await ctx.get(Tutor, {});
					return JSON.parse(
						action ? await tutor.submit({ action: JSON.stringify(action) }, ctx) : await tutor.context(ctx),
					);
				},
				context,
				{ principal: { kind: "worker", session } },
			);
		const spanish = await call(second, { kind: "continue" });
		assert.equal(spanish.courses.length, 1);
		assert.equal(spanish.pending.course, bundled[1].id);
		const design = await call(replacement);
		assert.equal(design.courses.length, 1);
		assert.equal(design.courses[0].id, bundled[0].id);
		assert.equal(design.pending, null);
		const beforeLookup = await snapshot();
		const foreign = await call(replacement, {
			kind: "read_skills",
			view: "progress",
			course: spanish.pending.course,
			skillId: spanish.pending.skill,
		});
		assert.deepEqual(foreign.items, []);
		assert.deepEqual(await snapshot(), beforeLookup);
		await assert.rejects(call(replacement, { kind: "skip" }));
		await assert.rejects(
			call(replacement, { kind: "question", id: spanish.pending.id, question: "Wrong room", help: "" }),
		);
		const reset = async (course: string, replacement: SessionId | null) => {
			const { revision } = await snapshot();
			await server.host.root(
				async (ctx) => (await ctx.get(Profile, {})).resetCourse({ course, replacement, revision }, ctx),
				context,
				{ principal },
			);
		};
		await reset(bundled[0].id, fresh);
		await assert.rejects(call(replacement));
		assert.equal((await call(second)).pending.id, spanish.pending.id);
		const restarted = (await snapshot()).state as State;
		assert.equal(restarted.courses[0].placement, 0);
		assert.deepEqual(restarted.courses[0].skills, {});
		assert.deepEqual(restarted.courses[0].reviews, {});
		assert.equal((await call(fresh)).remainingSeconds, design.remainingSeconds);
		await reset(bundled[1].id, null);
		await assert.rejects(call(second));
		assert.equal(((await snapshot()).state as State).pending, null);
		assert.equal((await call(fresh)).courses[0].id, bundled[0].id);
		assert.deepEqual(server.errors, []);
	} finally {
		await server.close(context);
	}
});

it("separates builders, saves concurrent proposals and rejects the retired builder after enrollment", async () => {
	const server = await testServer({ plugins: [root, TEST_MODEL_PROVIDER] }, context);
	try {
		const principal = await owner(server, context);
		const create = await privateSessions(() => server, ["Researching one.", "Researching two."]);
		const builders = [await create(), await create()];
		const goals = ["Explain inflation".repeat(200), "Read a map"];
		const edit = (action: unknown, revision: number, created?: SessionId) =>
			server.host.root(
				async (ctx) =>
					(await ctx.get(Profile, {})).change(
						{ action: JSON.stringify(action), timeZone: "UTC", revision, ...(created ? { created } : {}) },
						ctx,
					),
				context,
				{ principal },
			);
		for (const [index, goal] of goals.entries()) await edit({ kind: "draft", goal }, index, builders[index]);
		const snapshot = () =>
			server.host.root(async (ctx) => (await ctx.get(Profile, {})).snapshot.value!.state as State, context, {
				principal,
			});
		const call = (session: SessionId, action?: unknown) =>
			server.host.root(
				async (ctx) => {
					const tutor = await ctx.get(Tutor, {});
					return JSON.parse(
						action ? await tutor.submit({ action: JSON.stringify(action) }, ctx) : await tutor.context(ctx),
					);
				},
				context,
				{ principal: { kind: "worker", session } },
			);
		const { drafts } = await snapshot();
		assert.deepEqual(
			drafts.map((item) => item.builder),
			builders,
		);
		for (const [index, session] of builders.entries())
			assert.deepEqual(await call(session), { goal: goals[index], course: null });
		await assert.rejects(call(builders[0], { kind: "proposal", draftId: drafts[1].id, course: bundled[0] }));
		await assert.rejects(
			call(builders[0], { kind: "patch", draftId: drafts[1].id, patch: { title: "Wrong draft" } }),
		);
		await Promise.all(builders.map((session, index) => call(session, { kind: "proposal", course: bundled[index] })));
		assert.deepEqual(
			(await snapshot()).drafts.map((item) => item.course),
			bundled,
		);
		const enroll = { kind: "enrollDraft", draftId: drafts[0].id, target: 4 };
		await assert.rejects(edit(enroll, 4, builders[0]));
		const tutor = await create();
		await edit(enroll, 4, tutor);
		await assert.rejects(call(builders[0]));
		assert.equal((await call(tutor)).courses[0].id, bundled[0].id);
		assert.deepEqual((await call(builders[1])).course, bundled[1]);
		await edit({ kind: "discard", draftId: drafts[1].id }, 5);
		await assert.rejects(call(builders[1]));
		assert.deepEqual((await snapshot()).drafts, []);
		assert.deepEqual(server.errors, []);
	} finally {
		await server.close(context);
	}
});
