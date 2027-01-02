import assert from "node:assert/strict";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type JsonValue, until, Workspace } from "@earendil-works/pi-roam/v1";
import {
	builtInPlugin,
	owner,
	TEST_MODEL_PROVIDER,
	type TestHarness,
	testHarness,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";
import { Profile, Tutor } from "../contract.ts";
import { bundled } from "../engine/courses.ts";
import { applyLearnerAction } from "../engine/index.ts";
import { initial } from "../engine/plan.ts";
import { pideaPlugin } from "../plugin.ts";
import { newLearner } from "../server/learning.ts";
import { Store } from "../server/store.ts";
import { readSkills, teachingContext } from "../tutor/context.ts";

it("reports estimated active time across courses, not elapsed time", () => {
	const state = initial("UTC");
	state.spent = { spanish: 60, physics: 120 };
	assert.equal(teachingContext({ state }).remainingSeconds, 120);
	state.extraSeconds = 300;
	assert.equal(teachingContext({ state }).remainingSeconds, 420);
});

const root = fileURLToPath(new URL("../", import.meta.url));

async function ask(agent: TestHarness, input: string, verb: string, args: Record<string, JsonValue>, response: string) {
	agent.respond([
		fauxAssistantMessage([fauxToolCall(`pidea__${verb}`, args)], { stopReason: "toolUse" }),
		fauxAssistantMessage([fauxText(response)]),
	]);
	assert.equal((await agent.ask(input, context)).status, "done");
	assert.deepEqual(agent.errors, []);
	assert(agent.sections().has("pidea"));
	const result = agent.results().at(-1);
	assert(result && !result.isError, result?.text);
	return JSON.parse(result.text);
}

it("offers tutoring only after private binding and keeps it across worker restarts", async () => {
	const server = await testServer({ plugins: [root, TEST_MODEL_PROVIDER] }, context);
	let agent: TestHarness | undefined;
	try {
		agent = await testHarness(server, { plugins: [root] }, context);
		const { session, workspace } = agent;
		agent.respond([fauxAssistantMessage([fauxText("Hello.")])]);
		assert.equal((await agent.ask("Hello.", context)).status, "done");
		assert(!agent.sections().has("pidea"));
		const principal = await owner(server, context);
		await server.host.root(
			async (ctx) => {
				const place = await ctx.get(Workspace, { workspace });
				await place.setPrivate!({ private: true }, ctx);
				const profile = await ctx.get(Profile, {});

				const course = bundled.find((course) => course.id === "spanish");
				await profile.change(
					{ action: JSON.stringify({ kind: "enroll", course, target: 4 }), timeZone: "UTC", revision: 0 },
					ctx,
				);
				await profile.bind({ course: "spanish", session, revision: 1, timeZone: "UTC" }, ctx);
			},
			context,
			{ principal },
		);
		const plan = await ask(agent, "Let's practice.", "continue", {}, "Let's start with a greeting.");
		assert.equal(plan.remainingSeconds, 300);
		const id = plan.pending.id;
		const question = "How would you greet your neighbor at 9 am?";
		await ask(agent, "I'm ready.", "question", { id, question, help: "" }, question);
		// Even a mistaken model cannot skip the pending activity on an unattended turn.
		const harness = await agent.harness(context);
		agent.respond([
			fauxAssistantMessage([fauxToolCall("pidea__skip", {})], { stopReason: "toolUse" }),
			fauxAssistantMessage([fauxText("Waiting.")]),
		]);
		const run = await harness.submit(
			undefined,
			{
				text: "Scheduled opening",
				author: { kind: "plugin", plugin: pideaPlugin.name, name: "Pidea" },
				requestId: "test-guard",
			},
			context,
		);
		await (await harness.durable.submission(run, context))!.wait(context);
		assert.equal(agent.results().at(-1)?.isError, true);
		await agent.restart(context);
		await agent.host.root(async (ctx) => {
			const tutor = await ctx.get(Tutor, {});
			await until(tutor.bound, (v) => v, ctx);
		}, context);
		const resumed = await ask(agent, "Could you repeat that?", "context", {}, question);
		assert.equal(resumed.pending.question, question);
		assert.equal(resumed.pending.id, id);
		const done = await ask(
			agent,
			"Buenos días.",
			"assess",
			{
				id,
				help: "",
				assessment: "Chose the morning greeting independently.",
				misconception: "",
				level: 4,
				rating: "Good",
				placementDone: false,
				focus: "",
			},
			"That's the morning greeting.",
		);
		assert.equal(done.pending, null);
		assert.equal(done.remainingSeconds, 300 - plan.pending.seconds);
		const overview = await ask(agent, "Show my progress.", "context", {}, "Checking.");
		assert.equal(overview.courses[0].assessedCount, 1);
		assert.equal(plan.courses[0].current.concept.id, plan.pending.concept);
		const progress = await ask(
			agent,
			"Check my skill.",
			"read_skills",
			{ view: "progress", skillId: plan.pending.skill },
			"You used a morning greeting independently.",
		);
		assert.equal(progress.items[0].progress.level, 4);
		const dates = await ask(
			agent,
			"When is the review?",
			"read_skills",
			{ view: "concepts", conceptId: plan.pending.concept },
			"Checked.",
		);
		assert.equal(dates.items.length, 1);
		assert(dates.items[0].dueAtEpochMs > 0);
	} finally {
		try {
			await agent?.close(context);
		} finally {
			await server.close(context);
		}
	}
});

it("uses normal Roam shell access for builder research, but not for a course tutor", async () => {
	const plugins = [root, builtInPlugin("environments"), builtInPlugin("tools")];
	const server = await testServer({ plugins: [root, TEST_MODEL_PROVIDER] }, context);
	try {
		const principal = await owner(server, context);
		const learner = newLearner(principal.person, "UTC");
		learner.state.drafts = [{ id: "existing", goal: "Learn Spanish", course: null }];
		await server.host.root(async (ctx) => {
			assert.ok(await (await ctx.get(Store, {})).save({ profile: learner }, ctx));
		}, context);
		for (const course of ["", bundled[0].id]) {
			const agent = await testHarness(server, { plugins, settings: "agent thing" }, context);
			try {
				const { workspace, session } = agent;
				await server.host.root(
					async (ctx) => {
						const place = await ctx.get(Workspace, { workspace });
						await place.setPrivate!({ private: true }, ctx);
						const profile = await ctx.get(Profile, {});
						const timeZone = "UTC";
						if (course)
							await profile.change(
								{
									action: JSON.stringify({ kind: "enroll", course: bundled[0], target: 4 }),
									timeZone,
									revision: 4,
								},
								ctx,
							);
						if (course) await profile.bind({ course, session, timeZone, revision: 5 }, ctx);
						else
							await profile.change(
								{
									action: JSON.stringify({ kind: "openBuilder", draftId: "existing" }),
									created: session,
									timeZone,
									revision: 1,
								},
								ctx,
							);
					},
					context,
					{ principal },
				);
				await agent.host.root(async (ctx) => {
					const tutor = await ctx.get(Tutor, {});
					await until(tutor.bound, (v) => v, ctx);
					if (!course) await until(tutor.builder, (v) => v, ctx);
				}, context);
				const harness = await agent.harness(context);
				agent.respond([
					fauxAssistantMessage([fauxToolCall("bash", { command: "printf pidea-research" })], {
						stopReason: "toolUse",
					}),
					fauxAssistantMessage([fauxText("Done.")]),
				]);
				const run = await harness.submit(
					undefined,
					{
						text: course ? "Open a lesson" : "Research a course",
						author: { kind: "plugin", plugin: pideaPlugin.name, name: "Pidea" },
						requestId: "test-research",
					},
					context,
				);
				await (await harness.durable.submission(run, context))!.wait(context);
				const result = agent.results().at(-1);
				assert.ok(result);
				assert.equal(result.isError, !!course, result.text);
				assert.match(result.text, course ? /Use only Pidea tools/ : /pidea-research/);
				assert.match(agent.sections().get("pidea") ?? "", course ? /patient tutor/ : /Course Builder/);
				if (!course) {
					const { id, title, goals, skills } = bundled[1];
					await ask(
						agent,
						"Save this curriculum for review.",
						"proposal",
						{ id, title, goals, skills },
						"Ready to review.",
					);
					const added = Array.from({ length: 50 }, (_, i) => ({
						id: `new-${i}`,
						title: `Skill ${i}`,
						branch: "Advanced",
						prerequisites: [skills[0].id],
						concepts: Array.from({ length: 15 }, (_, j) => ({
							id: `concept-${i}-${j}`,
							objective: `Practice ${"a".repeat(120)}`,
						})),
					}));
					assert.ok(JSON.stringify(added).length > 100_000);
					await ask(agent, "Add an advanced branch.", "patch", { skills: added }, "Saved.");
					const summary = await ask(agent, "Check scope.", "context", {}, "Checked.");
					assert.equal(summary.summaryOnly, true);
					assert.equal(summary.course.branches.Advanced, 50);
					const page = await ask(
						agent,
						"Inspect branch.",
						"read_skills",
						{ branch: "Advanced", offset: 10 },
						"Checked.",
					);
					assert.deepEqual(page.skills, added.slice(10, 20));
					assert.equal(page.nextOffset, 20);
					const retained = await ask(
						agent,
						"Check original skill.",
						"read_skills",
						{ skillId: skills[0].id },
						"Checked.",
					);
					assert.deepEqual(retained.skills, [skills[0]]);
				}
				assert.deepEqual(agent.errors, []);
			} finally {
				await agent.close(context);
			}
		}
	} finally {
		await server.close(context);
	}
});

it("bounds routine context and pages through cross-branch prerequisites and related concepts", () => {
	const course = {
		...bundled[0],
		skills: Array.from({ length: 1000 }, (_, i) => ({
			id: `skill-${i}`,
			title: `Skill ${i}`,
			branch: i < 500 ? "Basics" : "Advanced",
			prerequisites: i ? [`skill-${i - 1}`] : [],
			concepts: [{ id: `idea-${i}`, objective: `Objective ${i}` }],
		})),
	};
	const state = applyLearnerAction(initial("UTC"), { kind: "enroll", course, target: 4 }, Date.now());
	const [enrollment] = state.courses;
	enrollment.focus = "skill-500";
	enrollment.reviews["idea-499"] = { due: 123, card: "private-card", model: "model" };
	const context = teachingContext({ state });
	assert.equal(context.courses[0].skillCount, 1000);
	assert.equal(context.courses[0].current?.id, "skill-500");
	assert.ok(JSON.stringify(context).length < 2500);
	assert.deepEqual(readSkills(enrollment, { view: "branches" }).items, [
		{ branch: "Basics", skillCount: 500 },
		{ branch: "Advanced", skillCount: 500 },
	]);
	assert.equal(readSkills(enrollment, { view: "skills", branch: "Advanced" }).nextOffset, 10);
	const chain = readSkills(enrollment, { view: "prerequisites", skillId: "skill-501" });
	assert.equal(chain.nextOffset, 10);
	assert.deepEqual(
		chain.items.slice(0, 2).map((row) => "id" in row && row.id),
		["skill-500", "skill-499"],
	);
	const concepts = readSkills(enrollment, { view: "concepts", branch: "Basics", offset: 499 });
	assert.deepEqual(concepts.items, [
		{ skillId: "skill-499", id: "idea-499", objective: "Objective 499", dueAtEpochMs: 123 },
	]);
	assert.equal(concepts.nextOffset, null);
	assert.throws(() => readSkills(enrollment, { view: "prerequisites" }));
	assert.throws(() => readSkills(enrollment, { view: "skills", offset: -1 }));
});
