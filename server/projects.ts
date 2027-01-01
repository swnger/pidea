import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import {
	type ChildRow,
	invalid,
	MovePreview,
	NAME_MAX,
	type PersonId,
	PI_WORKSPACE,
	type SessionId,
	sessionOf,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import type { Root } from "./access.ts";
import { bindingFor, sessionIds } from "./sessions.ts";
import { type Learner, Store } from "./store.ts";

// Workspace operations use the signed-in caller's grants, never a server principal.
async function child(parent: WorkspaceId, id: WorkspaceId, ctx: Root) {
	const place = await ctx.get(Workspace, { workspace: parent });
	const rows = await place.children.watch(ctx);
	try {
		return rows.value.rows.find((row) => row.workspace === id);
	} finally {
		await rows.stop();
	}
}
function privateChat(row: ChildRow) {
	return (
		row.kind === SessionWorkspace.name &&
		row.presence.kind === "present" &&
		row.presence.access.private &&
		row.presence.access.count === 0
	);
}
async function maker(parent: WorkspaceId, ctx: Root) {
	const make = withTicks(await ctx.get(Workspace, { workspace: parent }), "make");
	if (!make) throw invalid("args", "You need permission to create private projects and sessions in Roam.");
	return make;
}
async function checkProject(project: WorkspaceId, ctx: Root) {
	const row = await child(PI_WORKSPACE, project, ctx);
	if (
		row?.kind !== Project.name ||
		row.presence.kind !== "present" ||
		!row.presence.access.private ||
		row.presence.access.count !== 0 ||
		!withTicks(await ctx.get(Workspace, { workspace: project }), "share")
	)
		throw invalid(
			"args",
			"Restore your private Pidea project under Global and remove any sharing before continuing.",
		);
}
async function ensureProject(person: PersonId, home: string, ctx: Root) {
	const store = await ctx.get(Store, {});
	const previous = await store.project({ person }, ctx);
	if (previous) {
		// A deleted project can be replaced. An archived one may still contain
		// every lesson, so point to it rather than silently splitting the library.
		const [status] = await (await ctx.get(Things, {})).archivedOf({ workspaces: [previous] }, ctx);
		if (status?.archived)
			throw invalid("args", "Restore the archived Pidea project in Roam before creating more chats.");
		if (status) {
			await checkProject(previous, ctx);
			return previous;
		}
	}
	const make = await maker(PI_WORKSPACE, ctx);
	// The project needs an existing folder. Individual chats still use private scratch locations.
	const folder = join(home, ".pidea", person);
	await mkdir(folder, { recursive: true, mode: 0o700 });
	const { workspace } = await make.makeWorkspace(
		{ kind: Project.name, name: "Pidea", input: { folder, private: true } },
		ctx,
	);
	await store.rememberProject({ person, project: workspace }, ctx);
	return workspace;
}

export function projectFor(person: PersonId, home: string) {
	// The Profile object is shared by this learner's tabs. Serialize first use.
	let pending: Promise<unknown> = Promise.resolve();
	function project(ctx: Root) {
		const result = pending.then(() => ensureProject(person, home, ctx));
		pending = result.then(
			() => undefined,
			() => undefined,
		);
		return result;
	}
	return {
		async newChat({ role, title }: { role: "Tutor" | "Builder"; title: string }, ctx: Root) {
			const make = await maker(await project(ctx), ctx);
			const name = Array.from(`${role} · ${title.trim()}`).slice(0, NAME_MAX).join("");
			const { workspace } = await make.makeWorkspace(
				{ kind: SessionWorkspace.name, name, input: { shared: false, location: null } },
				ctx,
			);
			return sessionOf(workspace);
		},
		async archiveChat({ session }: { session: SessionId }, ctx: Root) {
			const store = await ctx.get(Store, {});
			const saved = await store.project({ person }, ctx);
			const info = (await ctx.get(Workspace, { workspace: session })).info.value;
			const parent = info.parent;
			const global = (await ctx.get(Workspace, { workspace: PI_WORKSPACE })).info.value.workspace;
			if (!parent || (parent !== global && parent !== saved))
				throw invalid("args", "This conversation is outside the Pidea project.");
			const row = await child(parent, session, ctx);
			if (
				!row ||
				!privateChat(row) ||
				!(row.name.startsWith("Pidea · ") || (parent === saved && /^(Tutor|Builder) · /.test(row.name)))
			)
				throw invalid("args", "Only an unshared private Pidea conversation can be archived.");
			const move = withTicks(await ctx.get(Workspace, { workspace: parent }), "move");
			if (!move) throw invalid("args", "You need permission to archive this conversation.");
			await move.archiveWorkspace({ workspace: session, archived: true }, ctx);
			return null;
		},
		async organize(ctx: Root) {
			const store = await ctx.get(Store, {});
			const learner = (await store.read({ person }, ctx)) as Learner | null;
			if (!learner) return { moved: 0, skipped: 0 };
			const move = withTicks(await ctx.get(Workspace, { workspace: PI_WORKSPACE }), "move");
			if (!move) throw invalid("args", "You need permission to move sessions from Global.");
			const parent = move.info.value.workspace;
			const to = await project(ctx);
			let moved = 0,
				skipped = 0;
			for (const session of sessionIds(learner)) {
				if (!bindingFor(learner, session)) continue;
				const row = await child(PI_WORKSPACE, session, ctx);
				if (!row) continue;
				if (!privateChat(row) || !row.name.startsWith("Pidea · ")) {
					skipped++;
					continue;
				}
				const preview = await ctx.get(MovePreview, { parent, workspace: session, to });
				const report = preview.report.value;
				preview.release();
				if (
					report.things.length ||
					report.unseenThings ||
					report.parties.length ||
					report.unseenParties ||
					report.choices.length ||
					report.groupUses.roles ||
					report.groupUses.invites ||
					report.archivedLeftOut
				) {
					skipped++;
					continue;
				}
				await move.moveWorkspace({ workspace: session, to }, ctx);
				moved++;
			}
			return { moved, skipped };
		},
	};
}
