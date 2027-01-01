import { invalid, type PersonId, type SessionId, uuidv7 } from "@earendil-works/pi-roam/v1";
import { act, initial, nextRun, plan, teach, today } from "../engine/index.ts";
import { rollDay } from "../engine/plan.ts";
import type { Action, Reply } from "../engine/types.ts";
import type { Learner } from "./store.ts";

export function newLearner(person: PersonId, timeZone: string): Learner {
	return {
		person,
		state: initial(timeZone),
		revision: 0,
		session: null,
		goal: "",
		consent: false,
		next: 0,
		wake: 0,
		status: "",
		lastDay: "",
		request: "",
		scheduled: false,
		requestedAt: 0,
	};
}

// A nonzero request is an outbox entry. Never send it twice on an ambiguous handoff.
export function finishRequest(learner: Learner, status: string) {
	learner.request = "";
	learner.scheduled = false;
	learner.requestedAt = 0;
	learner.status = status;
	learner.wake = learner.next;
}
function request(learner: Learner, now: number) {
	if (!learner.session) throw invalid("args", "Connect your tutor first.");
	learner.request = uuidv7();
	learner.requestedAt = now;
	learner.wake = now + 120_000;
	learner.status = "Waiting for your tutor. If interrupted, check the conversation before trying again.";
}
export function bind(learner: Learner, session: SessionId, now: number) {
	learner.session = session;
	learner.consent = false;
	learner.state.settings.enabled = false;
	learner.next = 0;
	finishRequest(learner, "Tutor connected. Choose a model in the session if no default is configured.");
	// A replacement session has no transcript. Recover the same activity, not a second one.
	if (learner.state.pending || learner.goal) request(learner, now);
}
function reschedule(learner: Learner, now: number) {
	// Invalidate queued, unanswered check-ins on a pause or edit. A question
	// already asked stays available for an unhurried answer.
	if (learner.scheduled && !learner.state.pending?.question) {
		learner.state.pending = null;
		finishRequest(learner, "");
	}
	const { settings } = learner.state;
	if (settings.enabled && !(learner.session && learner.consent))
		throw invalid("args", "Enable delivery in Pidea first.");
	learner.next = settings.enabled ? nextRun(settings, now) : 0;
	if (!learner.request) learner.wake = learner.next;
}
function assign(learner: Learner, now: number, options: Parameters<typeof plan>[2]) {
	if (learner.state.pending) return false;
	const activity = plan(learner.state, now, options)[0];
	if (!activity) return false;
	learner.state.pending = { ...activity, id: uuidv7(), question: "", help: "" };
	learner.lastDay = today(learner.state.settings, now);
	return true;
}
export function schedule(learner: Learner, now: number) {
	if (!learner.next || learner.next > now || !learner.state.settings.enabled || learner.request) return;
	learner.state = rollDay(learner.state, now);
	const { state } = learner;
	reschedule(learner, now);
	// Recompute today's occurrence, not the missed date. Never catch up before today's time or on an off day.
	const midnight = Temporal.PlainDate.from(state.day).toZonedDateTime(state.settings.timeZone).epochMilliseconds;
	if (
		nextRun(state.settings, midnight - 1) > now ||
		learner.lastDay === state.day ||
		state.pending ||
		learner.goal ||
		state.stopped ||
		Object.values(state.spent).some((seconds) => seconds > 0)
	)
		return;
	if (assign(learner, now, {})) {
		request(learner, now);
		learner.scheduled = true;
	}
}
export function change(learner: Learner, action: Action, now: number) {
	learner.state = act(learner.state, action, now);
	switch (action.kind) {
		case "settings":
			learner.consent = learner.state.settings.enabled;
			reschedule(learner, now);
			break;
		case "draft":
			if (learner.request || learner.state.pending)
				throw invalid("args", "Finish or skip the current question before drafting a course.");
			learner.goal = action.goal;
			request(learner, now);
			break;
		case "start":
			if (learner.request || learner.state.pending) return;
			if (!assign(learner, now, action)) throw invalid("args", "Nothing left in this plan.");
			request(learner, now);
			break;
		case "skip":
		case "stop":
		case "discard":
			learner.goal = "";
			finishRequest(learner, "");
			break;
		case "course":
			if (!learner.state.pending && !learner.goal) finishRequest(learner, "");
			break;
		case "extend":
		case "enroll":
			break;
		default:
			throw invalid("args", "Unknown learning action.");
	}
}

export function respond(learner: Learner, action: Reply, now: number) {
	learner.state = rollDay(learner.state, now);
	const previous = learner.state.pending;
	switch (action.kind) {
		case "continue":
			assign(learner, now, { reviewOnly: action.reviewOnly });
			return;
		case "settings":
			if (action.settings.enabled !== learner.state.settings.enabled)
				throw invalid("args", "Change delivery with pause or resume.");
			learner.state = act(learner.state, action, now);
			reschedule(learner, now);
			return;
		case "pause":
		case "skip":
		case "stop":
		case "question":
		case "assess":
		case "proposal":
		case "extend":
			break;
		default:
			throw invalid("args", "Unknown tutor action.");
	}
	const { state, log } = teach(learner.state, action, now);
	learner.state = state;
	switch (action.kind) {
		case "pause":
			reschedule(learner, now);
			break;
		case "question":
			if (!learner.request) learner.status = "";
			else {
				learner.status = "Question saved. Checking delivery…";
				learner.wake = Math.min(learner.wake, now + 15_000);
			}
			break;
		case "proposal":
			learner.goal = "";
			finishRequest(learner, "Your course draft is ready to preview.");
			break;
		case "skip":
		case "stop":
			learner.goal = "";
			finishRequest(learner, "");
			break;
		case "assess":
			finishRequest(learner, "");
			return {
				id: action.attempt.id,
				at: now,
				detail: {
					activity: previous,
					assessment: action.attempt,
					review: log ?? null,
					retention: state.settings.retention,
				},
			};
	}
}
