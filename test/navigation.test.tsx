import assert from "node:assert/strict";
import { it } from "node:test";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { SessionView } from "@earendil-works/pi-roam/v1/transcript";
import { useState } from "react";
import { useTutorSession } from "../navigation.tsx";

function TutorSetup() {
	const tutor = useTutorSession();
	const [error, setError] = useState("");
	async function start() {
		try {
			tutor.open(await tutor.create());
		} catch (error) {
			setError(String(error));
		}
	}
	return (
		<>
			<button type="button" onClick={start}>
				Start
			</button>
			<output aria-label="Setup error">{error}</output>
		</>
	);
}

it("creates a private tutor with no initial message and opens its transcript explicitly", async () => {
	const page = await componentPage({ as: "owner" });
	page.render(<TutorSetup />);
	await page.loaded();
	await page.user.click(await page.screen.findByRole("button", { name: "Start" }));
	await page.loaded();
	assert.equal(page.screen.getByRole("status", { name: "Setup error" }).textContent, "");
	const makes = page.calls.log.filter((call) => call.method === "makeWorkspace");
	assert.equal(makes.length, 1);
	assert.deepEqual(makes[0].args[0], {
		kind: SessionWorkspace.name,
		name: "Pidea · Tutor",
		input: { shared: false, location: null },
	});
	assert.ok(!page.calls.log.some((call) => call.method === "submit"));
	const move = page.moves.at(-1);
	assert.equal(move?.kind, "push");
	assert.equal(new URL(move.to, location.origin).searchParams.get("view"), SessionView);
});

it("does not fall back to a shared project when a learner cannot make a session in Global", async () => {
	const page = await componentPage({ as: "editor" });
	page.render(<TutorSetup />);
	await page.loaded();
	await page.user.click(await page.screen.findByRole("button", { name: "Start" }));
	await page.screen.findByText(/permission to create sessions in Global/);
	assert.ok(!page.calls.log.some((call) => call.method === "makeWorkspace"));
});
