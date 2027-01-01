import {
	type Ctx,
	callerKeyOf,
	forbidden,
	type PersonId,
	type PiRoamPrincipal,
	type SessionId,
	until,
	Workspace,
} from "@earendil-works/pi-roam/v1";
import { SessionAccess, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
export type Root = Ctx<PiRoamPrincipal>;

// A session id alone confers no authority. Check the learner's current rights even
// when the caller is a scheduled job or an already-running worker.
export async function assertTutor(root: Root, person: PersonId, session: SessionId) {
	const callerKey = callerKeyOf({ kind: "person", person });
	const place = await root.get(Workspace, { workspace: session });
	const access = await root.get(SessionAccess, { session, callerKey });
	try {
		const info = await until(place.info, () => true, root);
		const agent = await until(access.answer, (value) => value !== undefined, root);
		const role = await (await root.get(Things, {})).answerOf({ workspace: session, thing: session, callerKey }, root);
		if (
			info.kind !== SessionWorkspace.name ||
			!info.present ||
			!info.private ||
			!agent?.ticks.includes("send") ||
			!role?.ticks.includes("share")
		)
			throw forbidden("Pidea requires a private tutor session you administer.");
	} finally {
		access.release();
		place.release();
	}
}
