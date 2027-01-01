import assert from "node:assert/strict";
import { it } from "node:test";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { Pidea } from "../app/pidea.tsx";
import { bundled } from "../engine/courses.ts";
import { initial } from "../engine/plan.ts";
import type { Action } from "../engine/types.ts";

it("previews a course before enrollment and keeps scheduled lessons opt-in on a phone", async () => {
	const page = await componentPage({ as: "owner" });
	await page.setViewport({ phone: true, width: 360, height: 720 });
	const actions: Action[] = [];
	const state = initial("Europe/Berlin");
	const render = () =>
		page.render(
			<Pidea
				state={state}
				status=""
				next={null}
				bound
				pending={false}
				error=""
				dispatch={(action) => actions.push(action)}
				bind={() => assert.fail()}
				open={() => assert.fail()}
			/>,
		);
	render();
	await page.loaded();
	const click = async (name: string) => page.user.click(await page.screen.findByRole("button", { name }));
	await click("Choose a course");
	await page.user.click((await page.screen.findAllByRole("button", { name: "Preview" }))[0]);
	await page.screen.findByRole("heading", { name: bundled[0].title });
	assert.deepEqual(actions, []);
	await click("Enroll in course");
	assert.deepEqual(actions, [{ kind: "enroll", course: bundled[0], target: 4 }]);
	state.courses.push({
		course: bundled[0],
		target: 4,
		paused: false,
		minutes: 0,
		placement: 0,
		focus: "",
		skills: {},
		reviews: {},
	});
	render();
	await page.loaded();
	await click("Settings");
	const field = page.screen.getByRole("textbox", { name: bundled[0].title }).getBoundingClientRect();
	const apply = page.screen.getByRole("button", { name: "Apply" }).getBoundingClientRect();
	assert.ok(apply.left > field.right);
	assert.ok(
		Math.abs(apply.top + apply.height / 2 - field.top - field.height / 2) <= 1,
		JSON.stringify({ apply, field }),
	);
	const sunday = page.screen.getByRole("button", { name: "Sun", pressed: true });
	assert.ok(sunday.querySelector("svg"));
	await click("Sun");
	assert.equal(sunday.getAttribute("aria-pressed"), "false");
	assert.equal(sunday.querySelector("svg"), null);
	assert.equal(
		page.screen.getByRole("button", { name: "Sat" }).getBoundingClientRect().top,
		sunday.getBoundingClientRect().top,
	);
	assert.equal(actions.length, 1);
	await click("Enable scheduled lessons");
	assert.deepEqual(actions[1], {
		kind: "settings",
		settings: { ...state.settings, days: [1, 2, 3, 4, 5, 6], enabled: true },
	});
	const panel = page.screen.getByRole("navigation", { name: "Pidea" }).parentElement!.parentElement!.parentElement!;
	assert.ok(panel.scrollWidth <= panel.clientWidth);
});

it("opens an unanswered question without another start, then shows assessed progress", async () => {
	const page = await componentPage({ as: "owner" });
	const state = initial("UTC");
	const course = bundled[1];
	const skill = course.skills[0];
	const concept = skill.concepts[0];
	const enrollment = {
		course,
		paused: false,
		minutes: 0,
		target: 4,
		placement: -1,
		focus: skill.id,
		skills: {},
		reviews: {},
	};
	state.courses.push(enrollment);
	state.pending = {
		id: "question",
		course: course.id,
		skill: skill.id,
		concept: concept.id,
		seconds: 60,
		kind: "practice",
		question: "How would you introduce yourself?",
		help: "",
	};
	let opens = 0;
	const render = () =>
		page.render(
			<Pidea
				state={state}
				status=""
				next={null}
				bound
				pending={false}
				error=""
				dispatch={() => assert.fail()}
				bind={() => assert.fail()}
				open={() => opens++}
			/>,
		);
	render();
	await page.loaded();
	await page.screen.findByText(state.pending.question);
	await page.user.click(await page.screen.findByRole("button", { name: "Continue in tutor" }));
	assert.equal(opens, 1);
	await page.user.click(page.screen.getByRole("button", { name: "Open tutor" }));
	assert.equal(opens, 2);
	state.pending = null;
	const assessment = "You introduced yourself without a hint.";
	state.courses[0].skills[skill.id] = { level: 4, assessment, misconception: "", at: Date.now() };
	render();
	await page.loaded();
	await page.user.click(await page.screen.findByRole("button", { name: `View ${course.title}` }));
	await page.screen.findByText("4/5 · Applies independently");
	await page.screen.findByText(assessment);
	assert.equal(page.screen.getAllByText("Not assessed").length, course.skills.length - 1);
	assert.deepEqual(page.errors, []);
});
