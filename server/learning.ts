import { invalid, type PersonId, type SessionId, uuidv7 } from "@earendil-works/pi-roam/v1";
import { editCourse, findDraft, startDraft } from "../engine/drafts.ts";
import { applyLearnerAction, applyTutorAction, initial, nextRun, plan, today } from "../engine/index.ts";
import { type PlanOptions, rollDay } from "../engine/plan.ts";
import type { Action, Reply } from "../engine/types.ts";
import { sessionIds, tutors } from "./sessions.ts";
import type { Learner } from "./store.ts";

export function newLearner(person: PersonId, timeZone: string): Learner {
	return {
		person,
		state: { ...initial(timeZone), tutors: [] },
		revision: 0,
		session: null,
		goal: "",
		consent: false,
		next: 0,
		wakeAtMs: 0,
		status: "",
		lastOpeningDay: "",
		request: "",
		scheduled: false,
		requestedAtMs: 0,
	};
}

// A nonempty request is an outbox entry. Never send it twice on an ambiguous handoff.
export function finishRequest(learner: Learner, status: string) {
	learner.request = "";
	learner.scheduled = false;
	learner.requestedAtMs = 0;
	learner.status = status;
	learner.wakeAtMs = learner.next;
}
function request(learner: Learner, now: number) {
	if (!learner.session) throw invalid("args", "Connect your tutor first.");
	learner.request = uuidv7();
	learner.requestedAtMs = now;
	learner.wakeAtMs = now + 120_000;
	learner.status = "Waiting for your tutor. If interrupted, check the conversation before trying again.";
}
function replaceTutor(learner: Learner, course: string, session: SessionId | null) {
	const previous = tutors(learner).filter((item) => item.course);
	if (session && sessionIds(learner).includes(session)) throw invalid("args", "Create a fresh tutor for this course.");
	const remaining = previous.filter((item) => item.course !== course);
	if (session) remaining.push({ course, session });
	learner.state.tutors = remaining;
	// Never redirect an in-flight lesson when another course changes.
	if (
		(!learner.state.pending && !learner.goal) ||
		learner.state.pending?.course === course ||
		(learner.goal && !course)
	) {
		learner.session = session ?? remaining[0]?.session ?? null;
	}
}

export function bind(learner: Learner, session: SessionId, now: number, course: string) {
	if (!learner.state.courses.some((item) => item.course.id === course))
		throw invalid("args", "Choose an enrolled course.");
	const replacing = tutors(learner).some((item) => item.course === course);
	replaceTutor(learner, course, session);
	if (replacing && course) {
		learner.consent = false;
		learner.state.settings.enabled = false;
		learner.next = 0;
		if (!learner.request) learner.wakeAtMs = 0;
	}
	const resume = learner.state.pending?.course === course;
	if (resume || !learner.request)
		finishRequest(learner, "Tutor connected. Choose a model in the session if no default is configured.");
	if (resume) request(learner, now);
}

export function resetCourse(learner: Learner, course: string, replacement: SessionId | null) {
	const { state } = learner;
	const item = state.courses.find((item) => item.course.id === course);
	if (!item) throw invalid("args", "Choose an enrolled course.");
	if (state.pending?.course === course) {
		state.pending = null;
		finishRequest(learner, "");
	}
	replaceTutor(learner, course, replacement);
	if (replacement) {
		state.courses = state.courses.map((current) =>
			current === item ? { ...item, skills: {}, reviews: {}, focus: "", placement: 0 } : current,
		);
	} else {
		state.courses = state.courses.filter((current) => current !== item);
		state.drafts = state.drafts.filter((draft) => draft.editingCourseId !== course);
		// Removing a course doesn't buy another block of study time today.
		if (state.spent[course]) {
			state.spent.removed_seconds = (state.spent.removed_seconds ?? 0) + state.spent[course];
			delete state.spent[course];
		}
		if (!tutors(learner).some((item) => item.course)) {
			state.settings.enabled = false;
			learner.consent = false;
			learner.next = 0;
			if (!learner.request) learner.wakeAtMs = 0;
		}
	}
	if (!state.pending && !learner.goal) learner.status = "";
}

function reschedule(learner: Learner, now: number) {
	// Invalidate queued, unanswered check-ins on a pause or edit. A question
	// already asked stays available for an unhurried answer.
	if (learner.scheduled && !learner.state.pending?.question) {
		learner.state.pending = null;
		finishRequest(learner, "");
	}
	const { settings } = learner.state;
	if (settings.enabled && !learner.consent) throw invalid("args", "Enable delivery in Pidea first.");
	learner.next = settings.enabled ? nextRun(settings, now) : 0;
	if (!learner.request) learner.wakeAtMs = learner.next;
}
function assign(learner: Learner, now: number, options: PlanOptions) {
	if (learner.state.pending) return false;
	const connected = tutors(learner);
	for (const activity of plan(learner.state, now, options)) {
		const target = connected.find((item) => item.course === activity.course);
		if (!target) continue;
		learner.session = target.session;
		learner.state.pending = { ...activity, id: uuidv7(), question: "", help: "" };
		learner.lastOpeningDay = today(learner.state.settings, now);
		return true;
	}
	return false;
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
		learner.lastOpeningDay === state.day ||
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
export function change(learner: Learner, action: Action, now: number, created?: SessionId) {
	if (created && sessionIds(learner).includes(created)) throw invalid("args", "Create a fresh private session.");
	const approved = action.kind === "enrollDraft" ? findDraft(learner.state, action.draftId).course : null;
	learner.state.tutors = tutors(learner).filter((item) => item.course);
	learner.state = applyLearnerAction(learner.state, action, now);
	switch (action.kind) {
		case "settings": {
			const connected = new Set(
				tutors(learner)
					.map((item) => item.course)
					.filter(Boolean),
			);
			const missing = learner.state.courses.some(({ paused, course }) => !paused && !connected.has(course.id));
			if (learner.state.settings.enabled && (!connected.size || missing))
				throw invalid("args", "Connect each active course before enabling scheduled lessons.");
			learner.consent = learner.state.settings.enabled;
			reschedule(learner, now);
			break;
		}
		case "editCourse": {
			if (!created) throw invalid("args", "Create a dedicated builder to edit this course.");
			const id = uuidv7();
			learner.state = editCourse(learner.state, action.course, id);
			findDraft(learner.state, id).builder = created;
			return;
		}
		case "openBuilder": {
			const draft = findDraft(learner.state, action.draftId);
			if (!created || draft.builder) throw invalid("args", "This draft needs exactly one private builder.");
			draft.builder = created;
			return;
		}
		case "draft": {
			const requestId = uuidv7();
			const draft =
				action.draftId === undefined
					? startDraft(learner.state, requestId, action.goal)
					: findDraft(learner.state, action.draftId);
			if (created && draft.builder) throw invalid("args", "This draft already has a builder.");
			const session = created ?? (draft.builder as SessionId | undefined);
			if (!session) throw invalid("args", "Create a private builder for this draft.");
			draft.builder = session;
			if (action.draftId === undefined) learner.state.drafts.push(draft);
			return { session, requestId, draft, goal: action.goal };
		}
		case "enrollDraft": {
			if (!created || !approved) throw invalid("args", "Create a fresh tutor to enroll.");
			bind(learner, created, now, approved.id);
			return;
		}
		case "applyChanges":
		case "discard":
			return;
		case "start":
			if (learner.request || learner.state.pending) return;
			if (!assign(learner, now, action)) throw invalid("args", "Nothing left in this plan.");
			request(learner, now);
			break;
		case "skip":
		case "stop":
			learner.goal = "";
			finishRequest(learner, "");
			break;
		case "course":
			if (!learner.state.pending && !learner.goal) finishRequest(learner, "");
			break;
		case "extend":
		case "enroll":
			if (!learner.request) learner.status = "";
			break;
		default:
			throw invalid("args", "Unknown learning action.");
	}
}

export function respond(learner: Learner, action: Reply, now: number, course: string) {
	learner.state = rollDay(learner.state, now);
	const previous = learner.state.pending;
	if (!course || action.kind === "proposal" || learner.goal || (previous && previous.course !== course))
		throw invalid("args", "Finish the current activity in its own tutor first.");
	switch (action.kind) {
		case "continue":
			assign(learner, now, { course, reviewOnly: action.reviewOnly });
			return;
		case "settings":
			if (action.settings.enabled !== learner.state.settings.enabled)
				throw invalid("args", "Change delivery with pause or resume.");
			learner.state = applyLearnerAction(learner.state, action, now);
			reschedule(learner, now);
			return;
	}
	const { state, log } = applyTutorAction(learner.state, action, now);
	learner.state = state;
	switch (action.kind) {
		case "pause":
			reschedule(learner, now);
			break;
		case "question":
			if (!learner.request) learner.status = "";
			else {
				learner.status = "Question saved. Checking delivery…";
				learner.wakeAtMs = Math.min(learner.wakeAtMs, now + 15_000);
			}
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
