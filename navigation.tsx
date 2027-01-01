import {
	type FacetSelf,
	NAME_MAX,
	PI_WORKSPACE,
	type SessionId,
	sessionOf,
	type ViewId,
} from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { SessionView } from "@earendil-works/pi-roam/v1/transcript";
import { homePath, useAction, useLinks, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { type HomeTileProps, homePart, type PixelGlyph } from "@earendil-works/pi-roam/v1/web/home";
import { useLayoutEffect } from "react";

const TUTOR_PREFIX = "Pidea · ";

/** Creating a tutor, binding it to a learner and opening the conversation are separate actions. */
export function useTutorSession() {
	const global = useWorkspace(PI_WORKSPACE, []);
	const workspace = global.kind === "ready" ? global.held : undefined;
	const action = useAction(workspace);
	const links = useLinks();

	async function create(title?: string): Promise<SessionId> {
		if (global.kind === "loading") throw new Error("Still connecting to Roam. Please try again in a moment.");
		if (global.kind === "failed") throw new Error(global.error);
		const make = workspace?.can.make;
		if (!make) throw new Error("You need permission to create sessions in Global to set up a tutor.");
		const result = await action.run((context) =>
			make.makeWorkspace(
				{
					kind: SessionWorkspace.name,
					name: Array.from(TUTOR_PREFIX + (title?.trim() || "Tutor"))
						.slice(0, NAME_MAX)
						.join(""),
					// Inherit the default model, but never inherit a project folder or sharing settings.
					input: { shared: false, location: null },
				},
				context,
			),
		);
		if (result.kind === "busy") throw new Error("Your tutor session is already being created.");
		if (result.kind === "failed") throw new Error(result.error);
		return sessionOf(result.value.workspace);
	}

	async function archive(session: SessionId): Promise<void> {
		const move = workspace?.can.move;
		if (!move) throw new Error("You need permission to archive sessions in Global.");
		const result = await action.run(async (context) => {
			// Check Global's current children only on demand, not throughout the lesson.
			const children = await move.children.watch(context);
			try {
				const row = children.value.rows.find((child) => child.workspace === session);
				if (
					row?.kind !== SessionWorkspace.name ||
					!row.name.startsWith(TUTOR_PREFIX) ||
					row.presence.kind !== "present" ||
					!row.presence.access.private ||
					row.presence.access.count !== 0
				) {
					throw new Error("Only an unshared private Pidea tutor in Global can be archived.");
				}
				await move.archiveWorkspace({ workspace: session, archived: true }, context);
			} finally {
				await children.stop();
			}
		});
		if (result.kind === "busy") throw new Error("A tutor session change is already in progress.");
		if (result.kind === "failed") throw new Error(result.error);
	}

	function open(session: SessionId): void {
		// Without an explicit view, Roam can keep the session inside the drawing app.
		links.open({ kind: "workspace", workspace: session }, { kind: "view", view: SessionView });
	}

	return { create, archive, open };
}

/** A small π on Home's five-row grid. */
const PI_GLYPH: PixelGlyph = {
	columns: 6,
	cells: [
		[0, 0, "coral"],
		[0, 1, "coral"],
		[0, 2, "yellow"],
		[0, 3, "yellow"],
		[0, 4, "blue"],
		[0, 5, "cyan"],
		[1, 1, "coral"],
		[1, 4, "blue"],
		[2, 1, "coral"],
		[2, 4, "blue"],
		[3, 1, "coral"],
		[3, 4, "blue"],
		[4, 0, "coral"],
		[4, 4, "blue"],
		[4, 5, "cyan"],
	],
};

export function registerHomeTile(self: FacetSelf, app: ViewId): void {
	function PideaTile({ onTile }: HomeTileProps) {
		useLayoutEffect(() => {
			onTile({ title: "Pidea", glyph: PI_GLYPH, path: homePath([], app) });
		}, [app, onTile]);
		return null;
	}

	homePart(self, { slot: "tile", part: `${app}.tile`, component: PideaTile });
}
