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

export const requestLimit = 20_000;

function list(value: unknown, name: string, min: number, max = Infinity): unknown[] {
	check(
		Array.isArray(value) && value.length >= min && value.length <= max,
		max === Infinity ? `Expected at least ${min} ${name}.` : `Expected ${min} to ${max} ${name}.`,
	);
	return value;
}

/** Rebuild the public curriculum from a bounded allowlist. No learner or prompt fields survive. */
export function validateCourse(value: unknown): Course {
	const course = fields(value);
	check(course.schemaVersion === 1, "Unsupported course format.");
	check(
		JSON.stringify(course).length <= 2_000_000,
		"Course exceeds 2,000,000 JSON characters. Split it into courses.",
	);
	const concepts = new Set<string>();
	const skills = list(course.skills, "skills", 1).map((value) => {
		const skill = fields(value);
		return {
			id: id(skill.id),
			title: text(skill.title, 120),
			...(skill.branch === undefined ? {} : { branch: text(skill.branch, 120) }),
			prerequisites: list(skill.prerequisites, "prerequisites", 0).map(id),
			concepts: list(skill.concepts, "concepts per skill", 1).map((value) => {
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
	// Peel off prerequisites iteratively so long learning paths cannot overflow the stack.
	const dependents = new Map<string, string[]>();
	const remaining = new Map<string, number>();
	const ready: string[] = [];
	for (const skill of skills) {
		remaining.set(skill.id, skill.prerequisites.length);
		if (!skill.prerequisites.length) ready.push(skill.id);
		for (const key of skill.prerequisites) {
			check(byId.has(key), `Missing prerequisite: ${key}.`);
			const next = dependents.get(key) ?? [];
			next.push(skill.id);
			dependents.set(key, next);
		}
	}
	for (const key of ready) {
		for (const child of dependents.get(key) ?? []) {
			const count = remaining.get(child)! - 1;
			remaining.set(child, count);
			if (!count) ready.push(child);
		}
	}
	check(ready.length === skills.length, "Skill prerequisites form a cycle.");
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
