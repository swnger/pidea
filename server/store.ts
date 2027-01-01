import {
	arr,
	bool,
	eq,
	type FacetHost,
	gt,
	inArray,
	int,
	json,
	method,
	nul,
	obj,
	opt,
	PersonId,
	type PiRoamPrincipal,
	queries,
	query,
	SessionId,
	type Static,
	str,
	union,
	unknown,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { withDrafts } from "../engine/drafts.ts";
import type { State } from "../engine/types.ts";
import { pideaPlugin } from "../plugin.ts";
import { sessionIds } from "./sessions.ts";

// Read model and next wake-up live together. History is private, never sent to the page.
const Columns = {
	person: PersonId,
	revision: int(),
	session: union([SessionId, nul()]),
	next: int(),
	wakeAtMs: int(),
	status: str(),
	goal: str(),
	lastOpeningDay: str(),
	consent: bool(),
	request: str(),
	scheduled: bool(),
	requestedAtMs: int(),
	state: unknown(),
};
const ProfileRow = obj(Columns);
export type Learner = Omit<Static<typeof ProfileRow>, "state"> & { state: State };
const Profiles = pideaPlugin.table("profiles", {
	version: 1,
	columns: { ...Columns, session: json(Columns.session, { version: 1 }), state: json(Columns.state, { version: 1 }) },
	key: ["person"],
	indexes: { by_wake: ["wakeAtMs", "person"] },
});
const Projects = pideaPlugin.table("projects", {
	version: 1,
	columns: { person: PersonId, project: WorkspaceId },
	key: ["person"],
});
const Binding = { session: SessionId, person: PersonId };
const Bindings = pideaPlugin.table("bindings", { version: 1, columns: Binding, key: ["session"] });
const Attempt = { id: str(), at: int(), detail: unknown() };
const Attempts = pideaPlugin.table("attempts", {
	version: 1,
	columns: { person: PersonId, ...Attempt, detail: json(Attempt.detail, { version: 1 }) },
	key: ["person", "id"],
});
const Who = obj({ person: PersonId });
export const Store = pideaPlugin.local("store", {
	version: 2,
	params: {},
	members: {
		project: method(Who, union([WorkspaceId, nul()])),
		rememberProject: method(obj({ person: PersonId, project: WorkspaceId })),
		profiles: queries(ProfileRow, { one: Who, forTutor: obj({ people: arr(PersonId) }), upcoming: obj({}) }),
		bindings: queries(obj(Binding), { one: obj({ session: SessionId }) }),
		read: method(Who, union([ProfileRow, nul()])),
		save: method(obj({ profile: ProfileRow, attempt: opt(obj(Attempt)), clearCourse: opt(str()) }), bool()),
		forget: method(Who),
	},
});

function currentProfile(row: Static<typeof ProfileRow>) {
	return { ...row, state: withDrafts(row.state as State) };
}
export function serveStore(host: FacetHost<PiRoamPrincipal>) {
	host.serve(Store, (_, self) => {
		const projects = self.table(Projects),
			profiles = self.table(Profiles),
			bindings = self.table(Bindings),
			attempts = self.table(Attempts);
		return {
			project: (key, ctx) => self.tx(async (tx) => (await tx.get(projects, key))?.project ?? null, ctx),
			rememberProject: (row, ctx) =>
				self.tx(async (tx) => {
					tx.put(projects, row);
					return null;
				}, ctx),
			profiles: self.queries(
				profiles,
				{ map: currentProfile },
				{
					one: ({ person }: { person: PersonId }) => query(Profiles).where((row) => eq(row.person, person)),
					forTutor: ({ people }: { people: PersonId[] }) =>
						query(Profiles).where((row) => inArray(row.person, people)),
					upcoming: (_args: Record<never, never>) =>
						query(Profiles)
							.where((row) => gt(row.wakeAtMs, 0))
							.orderBy((row) => row.wakeAtMs, "asc")
							.orderBy((row) => row.person, "asc"),
				},
			),
			bindings: self.queries(
				bindings,
				{ map: (row) => row },
				{ one: ({ session }: { session: SessionId }) => query(Bindings).where((row) => eq(row.session, session)) },
			),
			read: ({ person }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(profiles, { person });
					return row ? currentProfile(row) : null;
				}, ctx),
			// A revision is a claim: two planners, browsers or assessments cannot both win.
			save: ({ profile, attempt, clearCourse }, ctx) =>
				self.tx(async (tx) => {
					const { person, revision } = profile;
					const old = await tx.get(profiles, { person });
					if ((old?.revision ?? 0) !== revision) return false;
					const previous = new Set(old ? sessionIds(old as Learner) : []);
					const sessions = sessionIds(profile as Learner);
					const next = new Set(sessions);
					if (next.size !== sessions.length) return false;
					// Check every claim before staging any writes: returning false commits the transaction.
					for (const session of next) {
						if (!previous.has(session) && (await tx.get(bindings, { session }))) return false;
					}
					if (attempt && (await tx.get(attempts, { person, id: attempt.id }))) return false;
					if (clearCourse !== undefined) {
						const history = query(Attempts).where((row) => eq(row.person, person));
						for await (const { id, detail } of tx.rows(attempts, history)) {
							if ((detail as { activity?: { course?: string } } | null)?.activity?.course === clearCourse)
								tx.delete(attempts, { person, id });
						}
					}
					if (attempt) tx.put(attempts, { person, ...attempt });
					for (const session of previous) if (!next.has(session)) tx.delete(bindings, { session });
					for (const session of next) if (!previous.has(session)) tx.put(bindings, { session, person });
					tx.put(profiles, { ...profile, revision: revision + 1 });
					return true;
				}, ctx),
			forget: ({ person }, ctx) =>
				self.tx(async (tx) => {
					const old = await tx.get(profiles, { person });
					if (old) for (const session of sessionIds(old as Learner)) tx.delete(bindings, { session });
					tx.deleteWhere(attempts, (row) => eq(row.person, person));
					tx.delete(projects, { person });
					tx.delete(profiles, { person });
					return null;
				}, ctx),
		};
	});
}
