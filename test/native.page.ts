import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, type SessionId } from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { openPage, owner } from "@earendil-works/pi-roam/v1/testing";
import { PideaApp, Profile, Tutor } from "../contract.ts";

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
