import {
	bool,
	int,
	lit,
	method,
	nul,
	obj,
	opt,
	PersonId,
	Server,
	SessionId,
	str,
	union,
	unknown,
} from "@earendil-works/pi-roam/v1";
import { pideaPlugin } from "./plugin.ts";
export const CheckIn = pideaPlugin.entry<{ label: string }>("check-in");
export const PideaApp = pideaPlugin.app("app");
export const messages = pideaPlugin.messages({ en: { title: "Pidea" }, de: { title: "Pidea" } });

// Identity comes from admission, never from a browser parameter or an agent's prompt.
export const Profile = pideaPlugin.remote("profile", {
	version: 5,
	params: {},
	hostAddress: () => Server(),
	admission: obj({ person: PersonId }),
	state: {
		snapshot: union([
			nul(),
			obj({ state: unknown(), status: str(), next: int(), session: union([SessionId, nul()]), revision: int() }),
		]),
	},
	methods: {
		newChat: method(obj({ role: union([lit("Tutor"), lit("Builder")]), title: str({ max: 2000 }) }), SessionId),
		archiveChat: method(obj({ session: SessionId })),
		organize: method(undefined, obj({ moved: int(), skipped: int() })),
		resetCourse: method(obj({ course: str({ max: 64 }), replacement: union([SessionId, nul()]), revision: int() })),
		bind: method(obj({ course: str({ max: 64 }), session: SessionId, revision: int(), timeZone: str({ max: 100 }) })),
		change: method(
			obj({
				created: opt(SessionId),
				action: str({ max: 2_100_000 }),
				timeZone: str({ max: 100 }),
				revision: int(),
			}),
		),
	},
});
export const Tutor = pideaPlugin.remote("tutor", {
	version: 3,
	params: {},
	hostAddress: () => Server(),
	admission: obj({ session: SessionId }),
	state: { builder: bool(), bound: bool(), learner: union([PersonId, nul()]) },
	methods: { context: method(undefined, str()), submit: method(obj({ action: str({ max: 2_100_000 }) }), str()) },
});
