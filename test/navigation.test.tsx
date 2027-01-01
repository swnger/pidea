import assert from "node:assert/strict";
import { it } from "node:test";
import { PI_WORKSPACE, type SessionId, sessionOf } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { SessionView } from "@earendil-works/pi-roam/v1/transcript";
import { useAction, useWorkspace } from "@earendil-works/pi-roam/v1/web";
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

function ArchiveSetup({ other }: { other?: { name: string; shared: boolean } }) {
	const tutor = useTutorSession();
	const global = useWorkspace(PI_WORKSPACE, []);
	const held = global.kind === "ready" ? global.held : undefined;
	const action = useAction(held);
	const [status, setStatus] = useState("");
	async function run() {
		try {
			let session: SessionId;
			if (other) {
				const make = held?.can.make;
				if (!make) throw new Error("Missing test setup permission");
				const result = await action.run((ctx) =>
					make.makeWorkspace(
						{ kind: SessionWorkspace.name, name: other.name, input: { shared: other.shared, location: null } },
						ctx,
					),
				);
				if (result.kind !== "done") throw new Error("Test setup failed");
				session = sessionOf(result.value.workspace);
			} else {
				session = await tutor.create("Calculus");
			}
			await tutor.archive(session);
			setStatus(`Archived ${session}`);
		} catch (error) {
			setStatus(String(error));
		}
	}
	return (
		<>
			<button type="button" onClick={run}>
				Archive
			</button>
			<output aria-label="Archive result">{status}</output>
		</>
	);
}

it("archives only the requested private course tutor via Global's Move", async () => {
	const page = await componentPage({ as: "owner" });
	page.render(<ArchiveSetup />);
	await page.loaded();
	await page.user.click(await page.screen.findByRole("button", { name: "Archive" }));
	const id = (await page.screen.findByText(/^Archived /)).textContent?.slice("Archived ".length);
	const make = page.calls.log.find((call) => call.method === "makeWorkspace");
	assert.deepEqual(make?.args[0], {
		kind: SessionWorkspace.name,
		name: "Pidea · Calculus",
		input: { shared: false, location: null },
	});
	assert.deepEqual(
		page.calls.log.filter((call) => call.method === "archiveWorkspace").map((call) => call.args[0]),
		[{ workspace: id, archived: true }],
	);
	assert.ok(!page.calls.log.some((call) => call.method === "removeWorkspace"));
});

for (const other of [
	{ name: "Pidea · Calculus", shared: true },
	{ name: "Other", shared: false },
]) {
	it(`refuses to archive ${other.shared ? "a shared tutor" : "an unrelated private session"}`, async () => {
		const page = await componentPage({ as: "owner" });
		page.render(<ArchiveSetup other={other} />);
		await page.loaded();
		await page.user.click(await page.screen.findByRole("button", { name: "Archive" }));
		await page.screen.findByText(/Only an unshared private/);
		assert.ok(!page.calls.log.some((call) => call.method === "archiveWorkspace"));
	});
}
