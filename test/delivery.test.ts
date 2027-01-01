import assert from "node:assert/strict";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, sessionOf, sleep, until } from "@earendil-works/pi-roam/v1";
import type { ModelId } from "@earendil-works/pi-roam/v1/providers";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	owner,
	person,
	TEST_MODEL_PROVIDER,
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

it("delivers once to a private native conversation, isolates profiles and survives a server restart", async () => {
	let server = await testServer({ plugins: [root, TEST_MODEL_PROVIDER] }, context);
	try {
		const principal = await owner(server, context);
		const other = await person(server, { name: "Another learner" }, context);
		const key = { person: principal.person };
		const pi = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
		const provider = await testModelProvider(server, { workspace: pi, by: principal, script: [question] }, context);
		const create = () =>
			server.host.root(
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
		const session = await create();
		const timeZone = "UTC";
		await server.host.root(
			async (ctx) => {
				const profile = await ctx.get(Profile, {});
				await profile.bind({ session, timeZone, revision: 0 }, ctx);
				const action = JSON.stringify({ kind: "enroll", course: bundled[0], target: 4 });
				await profile.change({ action, timeZone, revision: 1 }, ctx);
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
				await assert.rejects(profile.bind({ session, timeZone, revision: 0 }, ctx));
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
				await profile.bind({ session: replacement, timeZone, revision: snapshot.revision }, ctx);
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
		assert.deepEqual(server.errors, []);
	} finally {
		await server.close(context);
	}
});
