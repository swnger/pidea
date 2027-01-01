import assert from "node:assert/strict";
import { it } from "node:test";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { SessionView } from "@earendil-works/pi-roam/v1/transcript";
import { useOpenChat } from "../navigation.tsx";

function Chat() {
	const open = useOpenChat();
	return (
		<button type="button" onClick={() => open("chat" as SessionId)}>
			Open
		</button>
	);
}
it("opens the transcript explicitly without starting a lesson", async () => {
	const page = await componentPage({ as: "owner" });
	page.render(<Chat />);
	await page.loaded();
	await page.user.click(page.screen.getByRole("button", { name: "Open" }));
	const move = page.moves.at(-1);
	assert.equal(move?.kind, "push");
	assert.equal(new URL(move.to, location.origin).searchParams.get("view"), SessionView);
	assert.ok(!page.calls.log.some((call) => call.method === "submit"));
});
