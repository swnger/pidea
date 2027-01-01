export type Course = {
	schemaVersion: 1;
	id: string;
	revision: number;
	title: string;
	goals: string[];
	skills: {
		id: string;
		title: string;
		branch?: string;
		prerequisites: string[];
		concepts: { id: string; objective: string; misconceptions?: string[] }[];
	}[];
};
export type Settings = {
	minutes: number;
	time: string;
	timeZone: string;
	days: number[];
	enabled: boolean;
	retention: number;
};
export type Progress = { level: number | null; assessment: string; misconception: string; at: number };
export type Review = { due: number; card: string; model: string };
export type Enrollment = {
	course: Course;
	paused: boolean;
	minutes: number;
	target: number;
	placement: number;
	focus: string;
	skills: Record<string, Progress>;
	reviews: Record<string, Review>;
};
export type Activity = {
	course: string;
	skill: string;
	concept: string;
	kind: "placement" | "review" | "practice" | "new";
	seconds: number;
};
export type Pending = Activity & { id: string; question: string; help: string };
export type CourseDraft = {
	editingCourseId?: string;
	builder?: string;
	id: string;
	goal: string;
	course: Course | null;
};
export type State = {
	tutors?: { course: string; session: string }[];
	settings: Settings;
	courses: Enrollment[];
	drafts: CourseDraft[];
	pending: Pending | null;
	day: string;
	spent: Record<string, number>;
	stopped: boolean;
	extraSeconds?: number;
};
export type Action =
	| { kind: "editCourse"; course: string }
	| { kind: "applyChanges"; draftId: string }
	| { kind: "enroll"; course: Course; target: number }
	| { kind: "enrollDraft"; draftId: string; target: number }
	| { kind: "settings"; settings: Settings }
	| { kind: "course"; course: string; paused: boolean; minutes: number; target: number; focus: string }
	| { kind: "skip" | "stop" | "extend" }
	| { kind: "start"; course?: string; skill?: string; reviewOnly?: boolean }
	| { kind: "discard"; draftId: string }
	| { kind: "openBuilder"; draftId: string }
	| { kind: "draft"; goal: string; draftId?: string };
export type Assessment = {
	id: string;
	rating: "Again" | "Hard" | "Good" | "Easy" | "Ungraded";
	level: number | null;
	assessment: string;
	misconception: string;
	help: string;
	placementDone: boolean;
	focus: string;
};
export type TutorAction =
	| { kind: "question"; id: string; question: string; help: string }
	| { kind: "assess"; attempt: Assessment }
	| { kind: "proposal"; course: Course; draftId?: string }
	| { kind: "skip" | "stop" | "extend" }
	| { kind: "pause"; paused: boolean };

/** Tutor protocol, including actions coordinated by the server rather than graded by the engine. */
export type Reply = TutorAction | { kind: "continue"; reviewOnly?: boolean } | { kind: "settings"; settings: Settings };
