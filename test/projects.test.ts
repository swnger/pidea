import assert from "node:assert/strict";
import { it } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	PI_WORKSPACE,
	sessionOf,
	Workspace,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { owner, person, testServer } from "@earendil-works/pi-roam/v1/testing";
import { Profile } from "../contract.ts";
import { bundled } from "../engine/courses.ts";
import { bind, change, newLearner } from "../server/learning.ts";
import { Store } from "../server/store.ts";

it("uses one private project per learner for both roles, even after a rename", async () => {
	const server = await testServer({ plugins: [process.cwd()] }, context);
	try {
		const principal = await owner(server, context);
		await server.host.root(
			async (ctx) => {
				const profile = await ctx.get(Profile, {});
				const session = await profile.newChat({ role: "Tutor", title: "Algebra" }, ctx);
				const info = (await ctx.get(Workspace, { workspace: session })).info.value;
				assert.ok(info.present && info.private && info.parent);
				assert.equal(info.name, "Tutor · Algebra");
				const project = await ctx.get(Workspace, { workspace: info.parent });
				const details = project.info.value;
				assert.ok(details.present && details.private);
				assert.equal(details.name, "Pidea");
				assert.equal(details.kind, Project.name);
				await withTicks(project, "rename")!.setName({ name: "Learning" }, ctx);
				const other = await profile.newChat({ role: "Builder", title: "Spanish" }, ctx);
				assert.equal((await ctx.get(Workspace, { workspace: other })).info.value.parent, info.parent);
				await profile.archiveChat({ session: other }, ctx);
				const move = withTicks(await ctx.get(Workspace, { workspace: PI_WORKSPACE }), "move")!;
				await move.archiveWorkspace({ workspace: info.parent, archived: true }, ctx);
				const create = () => profile.newChat({ role: "Builder", title: "More Spanish" }, ctx);
				await assert.rejects(create(), /Restore the archived/);
				await move.archiveWorkspace({ workspace: info.parent, archived: false }, ctx);
				const restored = await create();
				assert.equal((await ctx.get(Workspace, { workspace: restored })).info.value.parent, info.parent);
				await move.removeWorkspace({ workspace: info.parent }, ctx);
				const replacement = await create();
				assert.notEqual((await ctx.get(Workspace, { workspace: replacement })).info.value.parent, info.parent);
			},
			context,
			{ principal },
		);
	} finally {
		await server.close(context);
	}
});

it("previews and moves only bound private Pidea chats, preserving active lessons and the old archive path", async () => {
	const server = await testServer({ plugins: [process.cwd()] }, context);
	try {
		const principal = await owner(server, context);
		const key = { person: principal.person };
		const { tutor, builder, unrelated, legacy, shared, global } = await server.host.root(
			async (ctx) => {
				const place = await ctx.get(Workspace, { workspace: PI_WORKSPACE });
				const make = withTicks(place, "make")!;
				const start = async (name: string, shared = false) =>
					sessionOf(
						(
							await make.makeWorkspace(
								{ kind: SessionWorkspace.name, name, input: { shared, location: null } },
								ctx,
							)
						).workspace,
					);
				return {
					tutor: await start("Pidea · Tutor · Spanish"),
					builder: await start("Pidea · Builder · French"),
					unrelated: await start("Other"),
					legacy: await start("Pidea · Tutor · Other"),
					shared: await start("Pidea · Shared", true),
					global: place.info.value.workspace,
				};
			},
			context,
			{ principal },
		);
		const learner = newLearner(key.person, "UTC");
		const course = bundled[1];
		const now = Date.now();
		change(learner, { kind: "enroll", course, target: 4 }, now);
		bind(learner, tutor, now, course.id);
		change(learner, { kind: "draft", goal: "French" }, now, builder);
		change(learner, { kind: "start", course: course.id }, now);
		await server.host.root(
			async (ctx) => assert.ok(await (await ctx.get(Store, {})).save({ profile: learner }, ctx)),
			context,
		);
		await server.host.root(
			async (ctx) => {
				const profile = await ctx.get(Profile, {});
				const before = structuredClone(profile.snapshot.value);
				assert.deepEqual(await profile.organize(ctx), { moved: 2, skipped: 0 });
				const parent = async (workspace: typeof tutor) =>
					(await ctx.get(Workspace, { workspace })).info.value.parent;
				const project = await parent(tutor);
				assert.ok(project && project !== global);
				assert.equal(await parent(builder), project);
				assert.equal(await parent(legacy), global);
				assert.equal(await parent(unrelated), global);
				assert.equal(await parent(shared), global);
				assert.deepEqual(profile.snapshot.value, before);
				assert.deepEqual(await profile.organize(ctx), { moved: 0, skipped: 0 });
				await assert.rejects(profile.archiveChat({ session: unrelated }, ctx));
				await assert.rejects(profile.archiveChat({ session: shared }, ctx));
				await profile.archiveChat({ session: legacy }, ctx);
				await profile.change(
					{
						action: JSON.stringify({ kind: "discard", draftId: learner.state.drafts[0].id }),
						revision: before!.revision,
						timeZone: "UTC",
					},
					ctx,
				);
				await profile.archiveChat({ session: builder }, ctx);
			},
			context,
			{ principal },
		);
	} finally {
		await server.close(context);
	}
});

it("does not create projects on behalf of a learner without Global access", async () => {
	const server = await testServer({ plugins: [process.cwd()] }, context);
	try {
		const principal = await person(server, { name: "Another learner" }, context);
		await server.host.root(
			async (ctx) => {
				const profile = await ctx.get(Profile, {});
				await assert.rejects(profile.newChat({ role: "Tutor", title: "Spanish" }, ctx));
			},
			context,
			{ principal },
		);
	} finally {
		await server.close(context);
	}
});
