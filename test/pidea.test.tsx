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

it("routes course tutors independently and confirms resets without changing the schedule", async () => {
	const page = await componentPage({ as: "owner" });
	await page.setViewport({ phone: true, width: 360, height: 720 });
	const state = initial("UTC");
	const [first, second] = bundled;
	for (const course of [first, second])
		state.courses.push({
			course,
			target: 4,
			paused: false,
			minutes: 0,
			placement: 0,
			focus: "",
			skills: {},
			reviews: {},
		});
	const calls: string[] = [];
	const actions: Action[] = [];
	const bound = new Set([first.id]);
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
				forCourse={(id) => ({
					bound: bound.has(id),
					bind: () => calls.push(`bind:${id}`),
					open: () => calls.push(`open:${id}`),
				})}
				resetCourse={(id, kind) => calls.push(`${kind}:${id}`)}
			/>,
		);
	render();
	await page.loaded();
	const click = async (name: string) => page.user.click(await page.screen.findByRole("button", { name }));
	await click("Start placement");
	assert.deepEqual(actions, [{ kind: "start", course: first.id }]);
	await click("Chats");
	await click("Open tutor");
	await click("Settings");
	assert.equal(page.screen.queryByRole("button", { name: "Enable scheduled lessons" }), null);
	assert.equal(page.screen.queryByText("Course tutors"), null);
	assert.equal(page.screen.queryByRole("button", { name: "Create private tutor" }), null);
	await click("Courses");
	await click(`Details · ${second.title}`);
	await click("Create private tutor");
	assert.deepEqual(calls, [`open:${first.id}`, `open:${first.id}`, `bind:${second.id}`]);
	await click("Settings");
	state.courses[1].paused = true;
	render();
	await page.loaded();
	await page.screen.findByRole("button", { name: "Enable scheduled lessons" });
	const rect = (name: string) => page.screen.getByRole("button", { name }).getBoundingClientRect();
	await click("Courses");
	const open = rect("Open tutor");
	const details = rect(`Details · ${first.title}`);
	assert.equal(open.top, details.top);
	assert.ok(open.height >= 44 && details.height >= 44 && details.right <= 360);
	assert.equal(page.screen.queryByRole("button", { name: "Delete course…" }), null);
	await click(`Details · ${first.title}`);
	assert.equal(rect("Restart course…").width, rect("Replace tutor…").width);
	await click("Replace tutor…");
	await click("Create replacement");
	assert.equal(calls.at(-1), `bind:${first.id}`);
	await click("Courses");
	await click(`Details · ${second.title}`);
	await click("Delete course…");
	await click("Confirm delete");
	assert.equal(calls.at(-1), `delete:${second.id}`);
	bound.add(second.id);
	render();
	await page.loaded();
	await click("Courses");
	await click("Chats");
	await click(`Open tutor · ${second.title} · Paused`);
	await click(`Details · ${second.title}`);
	await click("Open tutor");
	await click("Restart course…");
	await click("Cancel");
	assert.equal(calls.length, 7);
	assert.equal(calls.at(-1), `open:${second.id}`);
	await click("Restart course…");
	await click("Confirm restart");
	assert.equal(calls.at(-1), `restart:${second.id}`);
	await click("Courses");
	await click("New course");
	await page.screen.findByRole("button", { name: "Draft course" });
	assert.ok(!calls.includes("bind:"));
	assert.equal(actions.length, 1);
	assert.deepEqual(page.errors, []);
});

it("shows named drafts on a phone and keeps New course available", async () => {
	const page = await componentPage({ as: "owner" });
	await page.setViewport({ phone: true, width: 360, height: 720 });
	const state = initial("UTC");
	state.drafts = bundled.map((course) => ({ id: course.id, goal: course.goals[0], course }));
	const actions: Action[] = [];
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
	await page.loaded();
	const click = async (name: string) => page.user.click(await page.screen.findByRole("button", { name }));
	await click("Courses");
	for (const draft of state.drafts) {
		page.screen.getByText(draft.course!.title);
		page.screen.getByText(draft.goal);
	}
	assert.equal(page.screen.getAllByText("Draft").length, 2);
	await page.user.click(page.screen.getAllByRole("button", { name: "Open builder" })[1]);
	assert.deepEqual(actions.pop(), { kind: "openBuilder", draftId: bundled[1].id });
	const previews = () => page.screen.getAllByRole("button", { name: "Preview" });
	assert.equal(previews().length, 2);
	await page.user.click(previews()[1]);
	await page.screen.findByRole("heading", { name: bundled[1].title });
	await click("Enroll in course");
	assert.deepEqual(actions, [{ kind: "enrollDraft", draftId: bundled[1].id, target: 4 }]);
	await click("← Courses");
	await page.user.click(previews()[0]);
	await click("Discard draft");
	await click("Confirm discard");
	assert.deepEqual(actions.at(-1), { kind: "discard", draftId: bundled[0].id });
	await click("New course");
	await page.screen.findByRole("button", { name: "Draft course" });
	assert.equal(previews().length, bundled.length);
	assert.deepEqual(page.errors, []);
});

it("keeps edits on the course and previews progress changes before applying or discarding", async () => {
	const page = await componentPage({ as: "owner" });
	await page.setViewport({ phone: true, width: 360, height: 720 });
	const state = initial("UTC");
	const course = bundled[0];
	state.courses.push({
		course,
		paused: false,
		target: 4,
		minutes: 0,
		placement: 0,
		focus: "",
		skills: {},
		reviews: {},
	});
	const actions: Action[] = [];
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
	const button = (name: string) => page.screen.getByRole("button", { name });
	const click = async (name: string) => page.user.click(await page.screen.findByRole("button", { name }));
	await click(`View ${course.title}`);
	await click("Edit course");
	assert.deepEqual(actions.pop(), { kind: "editCourse", course: course.id });
	const draftId = "edits";
	const skill = course.skills[0];
	state.drafts = [
		{
			id: draftId,
			goal: "Revise",
			builder: "chat",
			editingCourseId: course.id,
			course: {
				...course,
				title: "Proposed title",
				skills: [{ ...skill, id: "changed" }, ...course.skills.slice(1)],
			},
		},
	];
	render();
	await page.loaded();
	await click("Courses");
	page.screen.getByText("Unpublished changes");
	assert.equal(page.screen.queryByText("Drafts"), null);
	await click("Chats");
	page.screen.getByText("Tutors");
	page.screen.getByText("Builders");
	await click(`Open builder · ${course.title} · Editing`);
	assert.deepEqual(actions.pop(), { kind: "openBuilder", draftId });
	await click(`Details · ${course.title}`);
	await click("Open builder");
	assert.deepEqual(actions.pop(), { kind: "openBuilder", draftId });
	await click("Continue placement");
	assert.deepEqual(actions.pop(), { kind: "start", course: course.id });
	state.pending = {
		id: "pending",
		course: course.id,
		skill: skill.id,
		concept: skill.concepts[0].id,
		seconds: 60,
		kind: "practice",
		question: "Question?",
		help: "",
	};
	render();
	await page.loaded();
	await click("Preview changes");
	page.screen.getByText("Skills: 1 added · 1 removed");
	assert.equal(page.screen.queryByText("Learning goal"), null);
	assert.equal(page.screen.queryByText("Enroll in course"), null);
	assert.ok(button("Apply changes").matches(":disabled"));
	state.pending = null;
	render();
	await page.loaded();
	await click("Apply changes");
	assert.deepEqual(actions.pop(), { kind: "applyChanges", draftId });
	await click("Preview changes");
	await click("Discard changes");
	assert.deepEqual(actions, []);
	await click("Confirm discard");
	assert.deepEqual(actions, [{ kind: "discard", draftId }]);
	await page.screen.findByRole("heading", { name: course.title });
	assert.deepEqual(page.errors, []);
});
