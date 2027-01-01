import spanish from "../courses/spanish.json" with { type: "json" };
import systemDesign from "../courses/system-design.json" with { type: "json" };
import type { Course } from "./types.ts";
import { check, integer, text } from "./validation.ts";

// IDs become keys in progress and review records. Never allow inherited properties.
function id(value: unknown): string {
	check(
		typeof value === "string" &&
			value.length <= 64 &&
			/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(value) &&
			!Object.hasOwn(Object.prototype, value),
		"Use a short lowercase ID with letters, digits and hyphens.",
	);
	return value;
}

function fields(value: unknown): Record<string, unknown> {
	check(value !== null && typeof value === "object" && !Array.isArray(value), "Expected a course, skill or concept.");
	return value as Record<string, unknown>;
}

function list(value: unknown, name: string, min: number, max: number): unknown[] {
	check(Array.isArray(value) && value.length >= min && value.length <= max, `Expected ${min} to ${max} ${name}.`);
	return value;
}

/** Rebuild the public curriculum from a bounded allowlist. No learner or prompt fields survive. */
export function validateCourse(value: unknown): Course {
	const course = fields(value);
	check(course.schemaVersion === 1, "Unsupported course format.");
	const concepts = new Set<string>();
	const skills = list(course.skills, "skills", 1, 40).map((value) => {
		const skill = fields(value);
		return {
			id: id(skill.id),
			title: text(skill.title, 120),
			...(skill.branch === undefined ? {} : { branch: text(skill.branch, 120) }),
			prerequisites: list(skill.prerequisites, "prerequisites", 0, 40).map(id),
			concepts: list(skill.concepts, "concepts per skill", 1, 12).map((value) => {
				const concept = fields(value);
				const key = id(concept.id);
				check(!concepts.has(key), "Concept IDs must be unique within a course.");
				concepts.add(key);
				return {
					id: key,
					objective: text(concept.objective, 500),
					...(concept.misconceptions === undefined
						? {}
						: { misconceptions: list(concept.misconceptions, "misconceptions", 0, 5).map((v) => text(v, 300)) }),
				};
			}),
		};
	});
	const byId = new Map(skills.map((skill) => [skill.id, skill]));
	check(byId.size === skills.length, "Skill IDs must be unique.");
	const seen = new Set<string>();
	const path = new Set<string>();
	function visit(key: string) {
		if (seen.has(key)) return;
		const skill = byId.get(key);
		check(skill, `Missing prerequisite: ${key}.`);
		check(!path.has(key), "Skill prerequisites form a cycle.");
		path.add(key);
		for (const prerequisite of skill.prerequisites) visit(prerequisite);
		path.delete(key);
		seen.add(key);
	}
	for (const skill of skills) visit(skill.id);
	return {
		schemaVersion: 1,
		id: id(course.id),
		revision: integer(course.revision, 1, Number.MAX_SAFE_INTEGER),
		title: text(course.title, 120),
		goals: list(course.goals, "goals", 1, 10).map((goal) => text(goal, 500)),
		skills,
	};
}

export const bundled: Course[] = [systemDesign, spanish].map(validateCourse);
