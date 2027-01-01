import assert from "node:assert/strict";
import { it } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	PI_WORKSPACE,
	type SessionId,
	sessionOf,
	Workspace,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { openPage, owner } from "@earendil-works/pi-roam/v1/testing";
import { PideaApp, Profile, Tutor } from "../contract.ts";
import { bundled } from "../engine/courses.ts";
import type { State } from "../engine/types.ts";
import { newLearner } from "../server/learning.ts";
import { Store } from "../server/store.ts";

it(
	"enrolls without delivery, restarts with a fresh tutor and archives both conversations on reset and delete",
	{ timeout: 60000 },
	async () => {
		const page = await openPage(
			{ plugins: [process.cwd()], as: owner, viewport: { width: 1180, height: 840, phone: false } },
			context,
		);
		try {
			const { browser } = page;
			await page.open(`/?app=${PideaApp}`);
			const button = (name: string) =>
				`Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim()===${JSON.stringify(name)} && !b.disabled && !b.closest('[inert]'))`;
			const click = async (name: string) => {
				await browser.wait(`!!${button(name)}`);
				await browser.evaluate(`${button(name)}.click()`);
			};
			await browser.wait(`!!${button("Choose a course")}`);
			await click("Choose a course");
			await click("Preview");
			await click("Enroll in course");
			await browser.wait(`document.body.innerText.includes('in your library')`);
			await click("Go to Today");
			await click("Create private tutor");
			await browser.wait(`!!${button("Start placement")}`);
			await browser.reload();
			await browser.wait(`!!${button("Start placement")}`);
			assert.equal(await browser.evaluate(`document.body.innerText.includes('Scheduled lessons are off')`), true);
			// Use the worker contract to verify a live update while Today stays mounted.
			const session = await page.server.host.root(
				async (ctx) => (await ctx.get(Profile, {})).snapshot.value!.session!,
				context,
				{ principal: page.as },
			);
			await page.server.host.root(
				async (ctx) => {
					const tutor = await ctx.get(Tutor, {});
					const submit = (action: unknown) => tutor.submit({ action: JSON.stringify(action) }, ctx);
					const {
						pending: { id },
					} = JSON.parse(await submit({ kind: "continue" }));
					await submit({ kind: "question", id, question: "What happens when a server fails?", help: "" });
					await browser.wait(`!!${button("Continue in tutor")}`);
					await submit({
						kind: "assess",
						attempt: {
							id,
							assessment: "Explained failover independently.",
							help: "",
							level: 4,
							rating: "Good",
							placementDone: false,
							focus: "",
							misconception: "",
						},
					});
					await browser.wait(`!!${button("Continue placement")}`);
				},
				context,
				{ principal: { kind: "worker", session } },
			);
			await click("View →");
			await browser.wait(`document.body.innerText.includes('Explained failover independently.')`);
			const archived = async (session: SessionId) =>
				page.server.host.root(
					async (ctx) =>
						(await (await ctx.get(Things, {})).archivedOf({ workspaces: [session] }, ctx))[0].archived,
					context,
				);
			// An active course keeps its tutor, even though its editing conversation is archived.
			await click("Edit course");
			await browser.wait(`!document.body.innerText.includes('Skill map')`);
			const snapshot = () =>
				page.server.host.root(async (ctx) => (await ctx.get(Profile, {})).snapshot.value!.state as State, context, {
					principal: page.as,
				});
			const before = await snapshot();
			const editor = before.drafts[0].builder as SessionId;
			assert.ok(editor);
			assert.notEqual(editor, session);
			const revised = { ...before.courses[0].course, title: "Designing resilient systems" };
			await page.server.host.root(
				async (ctx) => {
					const builder = await ctx.get(Tutor, {});
					const copy = JSON.parse(await builder.context(ctx));
					assert.equal(copy.editingCourseId, revised.id);
					assert.deepEqual(copy.course, before.courses[0].course);
					await builder.submit({ action: JSON.stringify({ kind: "proposal", course: revised }) }, ctx);
				},
				context,
				{ principal: { kind: "worker", session: editor } },
			);
			assert.deepEqual((await snapshot()).courses, before.courses);
			await page.open(`/?app=${PideaApp}`);
			await click("Courses");
			await click("Details");
			await click("Preview changes");
			await browser.wait(`document.body.innerText.includes('Designing resilient systems')`);
			await click("Apply changes");
			await browser.wait(
				`!!${button("Edit course")} && document.body.innerText.includes('Designing resilient systems')`,
			);
			const after = await snapshot();
			assert.deepEqual(after.courses, [{ ...before.courses[0], course: revised }]);
			assert.deepEqual(after.tutors, before.tutors);
			assert.deepEqual(after.drafts, []);
			assert.ok(await archived(editor));
			assert.equal(await archived(session), false);
			await click("Restart course…");
			await click("Confirm restart");
			await browser.wait(
				`!!${button("Continue placement")} && !document.body.innerText.includes('Explained failover independently.')`,
			);
			const fresh = await page.server.host.root(
				async (ctx) => (await ctx.get(Profile, {})).snapshot.value!.session!,
				context,
				{ principal: page.as },
			);
			assert.notEqual(fresh, session);
			assert.ok(await archived(session), (await browser.evaluate("document.body.innerText")) as string);
			await click("Delete course…");
			await click("Confirm delete");
			await browser.wait(
				`!!${button("Courses")} && !document.body.innerText.includes('Saving…') && !document.body.innerText.includes('Skill map')`,
			);
			assert.ok(await archived(fresh), (await browser.evaluate("document.body.innerText")) as string);
			assert.deepEqual(page.server.pageErrors, []);
		} finally {
			await page.close(context);
		}
	},
);

it(
	"opens a dedicated builder for a saved draft, then archives it on enrollment or discard",
	{ timeout: 60000 },
	async () => {
		const page = await openPage(
			{ plugins: [process.cwd()], as: owner, viewport: { width: 390, height: 844, phone: true } },
			context,
		);
		try {
			const { browser } = page;
			const learner = newLearner(page.as.person, "UTC");
			learner.state.drafts = bundled.map((course) => ({ id: course.id, goal: course.goals[0], course }));
			await page.server.host.root(async (ctx) => {
				assert.ok(await (await ctx.get(Store, {})).save({ profile: learner }, ctx));
			}, context);
			const read = () =>
				page.server.host.root(async (ctx) => (await ctx.get(Profile, {})).snapshot.value!.state as State, context, {
					principal: page.as,
				});
			const click = async (name: string) => {
				const button = `Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim()===${JSON.stringify(name)} && !b.disabled && !b.closest('[inert]'))`;
				await browser.wait(`!!${button}`);
				await browser.evaluate(`${button}.click()`);
			};
			const preview = async () => {
				await page.open(`/?app=${PideaApp}`);
				await click("Courses");
				await click("Preview");
			};
			for (const [index, course] of bundled.entries()) {
				await preview();
				await click("Open Course Builder");
				await browser.wait(`!document.body.innerText.includes('Open Course Builder')`);
				const state = await read();
				const builder = state.drafts[0].builder as SessionId;
				assert.ok(builder);
				assert.equal(state.drafts[0].course?.title, course.title);
				assert.ok(state.drafts.slice(1).every((item) => !item.builder));
				await preview();
				if (!index) {
					await click("Enroll in course");
					await browser.wait(
						`document.body.innerText.includes('in your library') && !document.body.innerText.includes('Saving…')`,
					);
				} else {
					await click("Discard draft");
					await click("Confirm discard");
					await browser.wait(
						`document.body.innerText.includes('Active') && !document.body.innerText.includes('Saving…')`,
					);
				}
				const updated = await read();
				assert.ok(updated.tutors?.[0]?.session);
				assert.notEqual(updated.tutors[0].session, builder);
				assert.equal(updated.drafts.length, bundled.length - index - 1);
				const archived = await page.server.host.root(
					async (ctx) =>
						(await (await ctx.get(Things, {})).archivedOf({ workspaces: [builder] }, ctx))[0].archived,
					context,
				);
				assert.equal(archived, true, (await browser.evaluate("document.body.innerText")) as string);
			}
			assert.deepEqual(page.server.pageErrors, []);
		} finally {
			await page.close(context);
		}
	},
);

it("offers one migration in Settings for a legacy builder on a phone", { timeout: 45000 }, async () => {
	const page = await openPage(
		{ plugins: [process.cwd()], as: owner, viewport: { width: 390, height: 844, phone: true } },
		context,
	);
	try {
		const builder = await page.server.host.root(
			async (ctx) => {
				const make = withTicks(await ctx.get(Workspace, { workspace: PI_WORKSPACE }), "make")!;
				return sessionOf(
					(
						await make.makeWorkspace(
							{
								kind: SessionWorkspace.name,
								name: "Pidea · Builder · Spanish",
								input: { shared: false, location: null },
							},
							ctx,
						)
					).workspace,
				);
			},
			context,
			{ principal: page.as },
		);
		const learner = newLearner(page.as.person, "UTC");
		learner.state.drafts = [{ builder, course: null, id: "spanish", goal: "Spanish" }];
		await page.server.host.root(
			async (ctx) => assert.ok(await (await ctx.get(Store, {})).save({ profile: learner }, ctx)),
			context,
		);
		await page.open(`/?app=${PideaApp}`);
		const click = async (name: string) => {
			const button = `Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim()===${JSON.stringify(name)} && !b.disabled && !b.closest('[inert]'))`;
			await page.browser.wait(`!!${button}`);
			await page.browser.evaluate(`${button}.click()`);
		};
		await click("Settings");
		await click("Move chats to Pidea");
		await page.browser.wait(
			`document.body.innerText.includes('1 moved.') && !document.body.innerText.includes('Move chats to Pidea')`,
		);
		await page.server.host.root(
			async (ctx) => {
				const parent = (await ctx.get(Workspace, { workspace: builder })).info.value.parent!;
				const project = (await ctx.get(Workspace, { workspace: parent })).info.value;
				assert.equal(project.name, "Pidea");
				assert.ok(project.present && project.private);
			},
			context,
			{ principal: page.as },
		);
		assert.deepEqual(page.server.pageErrors, []);
	} finally {
		await page.close(context);
	}
});
