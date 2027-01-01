import { type Context, defineFacet, type SessionId, Translations } from "@earendil-works/pi-roam/v1";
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
import { initial, plan } from "./engine/plan.ts";
import type { Action, State } from "./engine/types.ts";
import { registerHomeTile, useOpenChat } from "./navigation.tsx";

export default defineFacet((_, self) => {
	self.contribute(Translations, messages.translations);
	appView(self, { id: PideaApp, title: messages.message("title"), icon: MenuBookIcon, component: Learning });
	registerHomeTile(self, PideaApp);
	entryRenderer(self, CheckIn, ({ entry }) => <span>{entry.data.label}</span>);
});

export function Learning() {
	const hold = useHeld(Profile, {}, ["snapshot"]);
	const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
	const saved = hold.kind === "ready" ? hold.held.data.snapshot : null;
	const state = saved ? (saved.state as State) : initial(timeZone);
	const current = state.pending?.course ?? plan(state, Date.now())[0]?.course ?? state.courses[0]?.course.id ?? "";
	function sessionFor(course: string) {
		return state.tutors?.find((item) => item.course === course)?.session as SessionId | undefined;
	}
	const session = sessionFor(current);
	const workspace = useWorkspace(session ?? undefined, ["info"]);
	const info = workspace.kind === "ready" ? workspace.held.data.info : null;
	const unavailable = session && workspace.kind !== "loading" && !(info?.present && info.private);
	const connection = useRegistry(PageConnection);
	const openChat = useOpenChat();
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
	const revision = snapshot?.revision ?? 0;
	function title(course: string) {
		return state.courses.find((item) => item.course.id === course)?.course.title ?? course;
	}
	function forCourse(course: string) {
		const target = sessionFor(course);
		return {
			bound: !!target && !(target === session && unavailable),
			open: () => {
				if (target) openChat(target);
			},
			bind: () => {
				void action.run(async (ctx) =>
					plain.bind(
						{
							course,
							session: await plain.newChat({ role: "Tutor", title: title(course) }, ctx),
							revision,
							timeZone,
						},
						ctx,
					),
				);
			},
		};
	}
	// The profile transaction must succeed before retiring any chat. Even if
	// one archive fails, try the other; neither retains access to the profile.
	async function archiveRetired(ctx: Context, ...sessions: (string | undefined)[]) {
		let failed = false;
		for (const session of sessions) {
			if (!session) continue;
			try {
				await plain.archiveChat({ session: session as SessionId }, ctx);
			} catch {
				failed = true;
			}
		}
		if (failed)
			throw new Error(
				"Changes saved. A disconnected conversation could not be archived. Check your sessions in Roam.",
			);
	}
	function editingDraft(course: string) {
		return state.drafts.find((item) => item.editingCourseId === course);
	}
	async function dispatch(change: Action) {
		const draft =
			change.kind === "editCourse"
				? editingDraft(change.course)
				: "draftId" in change
					? state.drafts.find((item) => item.id === change.draftId)
					: undefined;
		const builder = draft?.builder as SessionId | undefined;
		const building = change.kind === "draft" || change.kind === "openBuilder" || change.kind === "editCourse";
		if ((change.kind === "openBuilder" || change.kind === "editCourse") && builder) {
			openChat(builder);
			return;
		}
		const result = await action.run(async (ctx) => {
			let created: SessionId | undefined;
			if (building && !builder) {
				const label =
					change.kind === "editCourse"
						? state.courses.find((item) => item.course.id === change.course)?.course.title
						: (draft?.course?.title ?? draft?.goal ?? (change.kind === "draft" ? change.goal : undefined));
				if (!label) throw new Error("This course is no longer available.");
				created = await plain.newChat(
					{ role: "Builder", title: label.trim().replace(/\s+/g, " ").slice(0, 72) },
					ctx,
				);
			} else if (change.kind === "enrollDraft" && draft?.course) {
				created = await plain.newChat({ role: "Tutor", title: draft.course.title }, ctx);
			}
			await plain.change(
				{ action: JSON.stringify(change), revision, timeZone, ...(created ? { created } : {}) },
				ctx,
			);
			if (change.kind === "discard" || change.kind === "enrollDraft" || change.kind === "applyChanges")
				await archiveRetired(ctx, builder);
			return builder ?? created;
		});
		if (result.kind !== "done") return;
		if (building && result.value) openChat(result.value);
		if (change.kind === "start") forCourse(state.pending?.course ?? change.course ?? current).open();
	}
	function resetCourse(course: string, kind: "restart" | "delete") {
		const previous = sessionFor(course);
		const builder = kind === "delete" ? editingDraft(course)?.builder : undefined;
		void action.run(async (ctx) => {
			const replacement =
				kind === "restart" ? await plain.newChat({ role: "Tutor", title: title(course) }, ctx) : null;
			await plain.resetCourse({ course, replacement, revision }, ctx);
			await archiveRetired(ctx, previous, builder);
		});
	}
	return (
		<Pidea
			state={state}
			status={
				unavailable
					? "The previous tutor is no longer private or available. Restore it in Roam or create a new private tutor. Replacing it pauses delivery."
					: (snapshot?.status ?? "")
			}
			next={unavailable ? null : snapshot?.next || null}
			{...forCourse(current)}
			pending={action.pending}
			error={action.error ?? ""}
			dispatch={dispatch}
			forCourse={forCourse}
			resetCourse={resetCourse}
			organize={async () => {
				const result = await action.run((ctx) => plain.organize(ctx));
				return result.kind === "done" ? result.value : undefined;
			}}
		/>
	);
}
