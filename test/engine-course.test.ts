import assert from "node:assert/strict";
import { test } from "node:test";
import { bundled, validateCourse } from "../engine/courses.ts";

test("both courses use the same schema; retain only curriculum fields", () => {
	assert.deepEqual(
		bundled.map((c) => c.id),
		["system-design", "spanish"],
	);
	for (const course of bundled) {
		const copy = validateCourse({
			...course,
			learner: "private",
			skills: course.skills.map((skill) => ({ ...skill, progress: 4 })),
		});
		assert.deepEqual(copy, course);
		assert.notEqual(copy.skills, course.skills);
	}
});
test("reject invalid identifiers, prerequisites and unbounded text", () => {
	const course = bundled[0];
	const [first, second] = course.skills;
	for (const invalid of [
		null,
		{},
		{ ...course, schemaVersion: 2 },
		{ ...course, id: "constructor" },
		{ ...course, goals: [" "] },
		{ ...course, title: "x".repeat(121) },
		{ ...course, skills: [{ ...first, id: "__proto__" }] },
		{ ...course, skills: [first, { ...second, id: first.id }] },
		{ ...course, skills: [first, { ...second, concepts: first.concepts }] },
		{ ...course, skills: [second] },
		{ ...course, skills: [{ ...first, prerequisites: [second.id] }, second] },
	])
		assert.throws(() => validateCourse(invalid));
});
