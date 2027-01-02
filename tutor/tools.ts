import {
	arr,
	bool,
	described,
	forbidden,
	int,
	nul,
	num,
	obj,
	oneOf,
	opt,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { type ConversationId, chord } from "@earendil-works/pi-roam/v1/worker";
import { defineTool } from "@earendil-works/pi-roam/v1/worker/harness";
import { Tutor } from "../contract.ts";
import type { CoursePatch } from "../engine/drafts.ts";
import type { Reply } from "../engine/types.ts";
import type { SkillQuery, teachingContext } from "./context.ts";

const id = described(str(), "The current pending.id from pidea__context.");
const help = described(str({ max: 500 }), "Cumulative hints and assistance given, empty if unaided.");
const attempt = obj({
	id,
	help,
	rating: described(oneOf("Again", "Hard", "Good", "Easy", "Ungraded"), "Recall of the pending concept, not mastery."),
	level: described(union([int({ min: 0, max: 5 }), nul()]), "Skill level, null if no judgment."),
	assessment: described(str({ max: 1000 }), "Brief reason for the judgment and next practice idea, not a transcript."),
	misconception: described(str({ max: 500 }), "Outstanding misunderstanding or empty if none."),
	placementDone: described(bool(), "True only to conclude placement after at least three diagnostic questions."),
	focus: described(str(), "Suggested next skill id in this course, or empty for automatic selection."),
});
const slug = described(str({ max: 64 }), "Unique lowercase hyphenated slug starting with a letter.");
const title = str({ max: 120 });
const skillList = arr(
	obj({
		id: slug,
		title,
		branch: opt(title),
		prerequisites: described(arr(str()), "Earlier skill ids; empty for foundations."),
		concepts: arr(
			obj({
				id: slug,
				objective: described(str({ max: 500 }), "One retrievable or applicable idea."),
				misconceptions: opt(arr(str({ max: 300 }))),
			}),
		),
	}),
);
const curriculum = obj({
	id: slug,
	title,
	goals: arr(str({ max: 500 })),
	skills: skillList,
});
const preferences = obj({
	minutes: described(int({ min: 1, max: 120 }), "Total daily study minutes across all courses."),
	time: described(str(), "Local delivery time, HH:mm."),
	timeZone: described(str(), "IANA time zone, not a fixed offset."),
	days: described(arr(int({ min: 1, max: 7 })), "Active weekdays, Monday 1 through Sunday 7."),
	retention: described(num({ min: 0.7, max: 0.99 }), "Desired recall probability, not measured success."),
	enabled: described(bool(), "Preserve the current value; this cannot grant consent."),
});

// The session is implicit in Chord's principal. Callers cannot select a learner or a binding.
export function tutorTools(isTutor: (conversation: ConversationId) => boolean, role: "builder" | "tutor") {
	function tool<P extends object>(
		verb: string,
		description: string,
		parameters: P,
		action?: (
			args: Static<P>,
		) => Reply | { kind: "patch"; patch: CoursePatch } | ({ kind: "read_skills" } & Partial<SkillQuery>),
	) {
		return defineTool({
			name: `pidea__${verb}`,
			description,
			parameters,
			scope: "main",
			direct: true,
			callers: ["model"],
			executionMode: "sequential",
			replay: action && verb !== "read_skills" ? "unsafe" : "safe",
			execute: async (args, api, context) => {
				if (!isTutor(api.conversationId)) throw forbidden("Open the current Pidea tutor conversation.");
				const result = await chord(async (ctx) => {
					const tutor = await ctx.get(Tutor, {});
					return action ? tutor.submit({ action: JSON.stringify(action(args)) }, ctx) : tutor.context(ctx);
				}, context);
				if (role === "builder" || verb === "read_skills") return { output: [{ type: "text", text: result }] };
				const lesson: ReturnType<typeof teachingContext> = JSON.parse(result);
				const { pending, stopped, remainingSeconds } = lesson;
				const text = JSON.stringify(
					!action || verb === "continue" ? lesson : { pending, stopped, remainingSeconds },
				);
				return { output: [{ type: "text", text }] };
			},
		});
	}
	const contextTool = tool(
		"context",
		role === "builder"
			? "Read the goal and curriculum. Large drafts return branch counts; use read_skills for details."
			: "Read the assigned activity, settings, budget, course counts and current skill only. Use read_skills for details. Times in epoch milliseconds.",
		obj({}),
	);
	if (role === "builder")
		return [
			contextTool,
			tool(
				"read_skills",
				"Read up to 10 complete skills, optionally by exact branch (empty for unlabelled) or skill ID. Continue with nextOffset until null.",
				obj({ branch: opt(title), skillId: opt(slug), offset: opt(int({ min: 0 })) }),
				(args) => ({ kind: "read_skills", ...args }),
			),
			tool(
				"patch",
				"Update only the supplied draft fields. Append new skills or replace complete skills by ID (include all retained concepts). Omitted skills stay unchanged. Remove by skill ID. All prerequisites must resolve after this call.",
				obj({
					title: opt(title),
					goals: opt(arr(str({ max: 500 }))),
					skills: opt(skillList),
					remove: opt(arr(slug)),
				}),
				(patch) => ({ kind: "patch", patch }),
			),
			tool(
				"proposal",
				"Create or REPLACE the entire draft for learner approval. Use patch for incremental changes. Include 1–10 goals, at least one skill and one concept per skill, up to 5 misconceptions per concept. Total course limit: 2,000,000 JSON characters.",
				curriculum,
				(course) => ({
					kind: "proposal",

					course: { ...course, schemaVersion: 1, revision: 1 },
				}),
			),
		];
	return [
		contextTool,
		tool(
			"read_skills",
			"Read only this course. branches lists labels and counts. skills, progress and concepts accept exact branch (empty for unlabelled) or skillId filters. concepts includes due dates in epoch ms and accepts conceptId. prerequisites requires skillId and follows all prerequisite chains across branches (each item is required by requiredBy). Up to 10 items; continue with nextOffset until null.",
			obj({
				view: oneOf("branches", "skills", "prerequisites", "concepts", "progress"),
				branch: opt(title),
				skillId: opt(slug),
				conceptId: opt(slug),
				offset: opt(int({ min: 0 })),
			}),
			(args) => ({ kind: "read_skills", ...args }),
		),
		tool(
			"question",
			"Save an opening or follow-up on the pending activity before asking it. Then ask it verbatim and wait.",
			obj({ id, help, question: str({ max: 2000 }) }),
			(args) => ({ kind: "question", ...args }),
		),
		tool(
			"assess",
			"Record the pending activity once and close it. Do not score a skip or a missing reply.",
			attempt,
			(attempt) => ({ kind: "assess", attempt }),
		),
		tool(
			"continue",
			"Plan the next activity for interactive practice only. No pending means finish.",
			obj({ reviewOnly: opt(bool()) }),
			(args) => ({ kind: "continue", ...args }),
		),
		tool("skip", "Skip the current activity without grading.", obj({}), () => ({ kind: "skip" })),
		tool("stop", "Stop today's lesson without grading the pending activity.", obj({}), () => ({ kind: "stop" })),
		tool("extend", "Extend today's budget only by explicit learner request.", obj({}), () => ({ kind: "extend" })),
		tool(
			"pause",
			"Pause (true) or resume (false) previously authorized delivery by explicit learner request.",
			obj({ paused: bool() }),
			(args) => ({ kind: "pause", ...args }),
		),
		tool(
			"settings",
			"Change preferences by learner request. Copy all unchanged fields from pidea__context.",
			preferences,
			(settings) => ({ kind: "settings", settings }),
		),
	];
}
