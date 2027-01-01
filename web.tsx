import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
	appView,
	MenuBookIcon,
	PageConnection,
	useAction,
	useHeld,
	useRegistry,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { entryRenderer } from "@earendil-works/pi-roam/v1/web/transcript";
import { Pidea } from "./app/pidea.tsx";
import { CheckIn, messages, PideaApp, Profile } from "./contract.ts";
import { initial } from "./engine/plan.ts";
import type { Action, State } from "./engine/types.ts";
import { registerHomeTile, useTutorSession } from "./navigation.tsx";

export default defineFacet((_, self) => {
	self.contribute(Translations, messages.translations);
	appView(self, { id: PideaApp, title: messages.message("title"), icon: MenuBookIcon, component: Learning });
	registerHomeTile(self, PideaApp);
	entryRenderer(self, CheckIn, ({ entry }) => <span>{entry.data.label}</span>);
});

export function Learning() {
	const hold = useHeld(Profile, {}, ["snapshot"]);
	const session = hold.kind === "ready" ? hold.held.data.snapshot?.session : null;
	const workspace = useWorkspace(session ?? undefined, ["info"]);
	const info = workspace.kind === "ready" ? workspace.held.data.info : null;
	const unavailable = session && workspace.kind !== "loading" && !(info?.present && info.private);
	const connection = useRegistry(PageConnection);
	const tutor = useTutorSession();
	const action = useAction(hold.kind === "ready" ? hold.held : undefined);
	if (connection && connection !== "connected")
		return <output>Pidea is reconnecting. Your saved progress is safe.</output>;
	if (hold.kind === "loading") return <output>Opening your learning plan…</output>;
	if (hold.kind !== "ready")
		return <p role="alert">{hold.kind === "failed" ? hold.error : "Sign in to open your private learning plan."}</p>;
	const {
		data: { snapshot },
		plain,
	} = hold.held;
	const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
	const revision = snapshot?.revision ?? 0;

	function open() {
		if (session) tutor.open(session);
	}
	async function dispatch(change: Action) {
		const result = await action.run((ctx) =>
			plain.change({ action: JSON.stringify(change), revision, timeZone }, ctx),
		);
		if (result.kind === "done" && (change.kind === "start" || change.kind === "draft")) open();
	}
	function bind() {
		void action.run(async (ctx) => plain.bind({ session: await tutor.create(), revision, timeZone }, ctx));
	}
	return (
		<Pidea
			state={snapshot ? (snapshot.state as State) : initial(timeZone)}
			status={
				unavailable
					? "The previous tutor is no longer private or available. Restore it in Roam or create a new private tutor. Replacing it pauses delivery."
					: (snapshot?.status ?? "")
			}
			next={unavailable ? null : snapshot?.next || null}
			bound={!!session && !unavailable}
			pending={action.pending}
			error={action.error ?? ""}
			dispatch={dispatch}
			open={open}
			bind={bind}
		/>
	);
}
