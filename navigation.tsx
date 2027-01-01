import type { FacetSelf, SessionId, ViewId } from "@earendil-works/pi-roam/v1";
import { SessionView } from "@earendil-works/pi-roam/v1/transcript";
import { homePath, useLinks } from "@earendil-works/pi-roam/v1/web";
import { type HomeTileProps, homePart, type PixelGlyph } from "@earendil-works/pi-roam/v1/web/home";
import { useLayoutEffect } from "react";
export function useOpenChat() {
	const links = useLinks();
	return (session: SessionId) =>
		links.open({ kind: "workspace", workspace: session }, { kind: "view", view: SessionView });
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
