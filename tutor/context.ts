import type { Course, Enrollment, State } from "../engine/types.ts";
import { check, integer } from "../engine/validation.ts";

type Skill = Course["skills"][number];
function summary({ id, title, branch, concepts, prerequisites }: Skill) {
	return { id, title, branch: branch ?? "", conceptCount: concepts.length, prerequisiteCount: prerequisites.length };
}

// Keep routine turns independent of map size. Never send serialized scheduler cards.
export function teachingContext({ state, goal }: { state: State; goal?: string }) {
	const { pending, settings, courses, stopped, spent, day, extraSeconds = 0 } = state;
	const spentSeconds = Object.values(spent).reduce((total, seconds) => total + seconds, 0);
	return {
		goal,
		pending,
		settings,
		day,
		stopped,
		remainingSeconds: Math.max(0, settings.minutes * 60 + extraSeconds - spentSeconds),
		courses: courses.map(({ course, target, placement, focus, paused, skills, reviews }) => {
			const assigned = pending?.course === course.id ? pending : null;
			const current = course.skills.find((s) => s.id === (assigned?.skill ?? focus));
			const concept = assigned ? current?.concepts.find((c) => c.id === assigned.concept) : undefined;
			return {
				id: course.id,
				title: course.title,
				goals: course.goals,
				target,
				placement,
				focus,
				paused,
				skillCount: course.skills.length,
				assessedCount: Object.values(skills).filter((s) => s.level !== null).length,
				branchCount: new Set(course.skills.map((s) => s.branch ?? "")).size,
				current: current
					? {
							...summary(current),
							progress: skills[current.id] ?? null,
							concept,
							dueAtEpochMs: concept ? (reviews[concept.id]?.due ?? null) : undefined,
						}
					: null,
			};
		}),
	};
}

export type SkillQuery = {
	view: "branches" | "skills" | "prerequisites" | "concepts" | "progress";
	branch?: string;
	skillId?: string;
	conceptId?: string;
	offset?: number;
};

// Only the enrollment selected by the server's session binding is available here.
export function readSkills({ course, skills, reviews }: Enrollment, query: SkillQuery) {
	const { view, branch, skillId, conceptId } = query;
	const offset = integer(query.offset ?? 0, 0, Number.MAX_SAFE_INTEGER);
	function page<T>(items: Iterable<T>) {
		const rows: T[] = [];
		let index = 0;
		for (const row of items) {
			if (index++ < offset) continue;
			if (rows.length === 10) return { view, items: rows, nextOffset: offset + rows.length };
			rows.push(row);
		}
		return { view, items: rows, nextOffset: null };
	}
	const all = course.skills;
	if (view === "branches") {
		const counts = new Map<string, number>();
		for (const { branch = "" } of all) counts.set(branch, (counts.get(branch) ?? 0) + 1);
		return page(Array.from(counts, ([branch, skillCount]) => ({ branch, skillCount })));
	}
	if (view === "prerequisites") {
		const byId = new Map(all.map((skill) => [skill.id, skill]));
		const root = skillId && byId.get(skillId);
		check(root, "Choose a skill ID in this course.");
		// Walk breadth first across branches, retaining every edge of shared prerequisite paths.
		const queue = [root];
		const seen = new Set(queue);
		function* edges() {
			for (const child of queue)
				for (const key of child.prerequisites) {
					const parent = byId.get(key)!;
					yield { requiredBy: child.id, ...summary(parent), level: skills[key]?.level ?? null };
					if (!seen.has(parent)) {
						seen.add(parent);
						queue.push(parent);
					}
				}
		}
		return page(edges());
	}
	const matches = all.filter(
		(s) => (branch === undefined || (s.branch ?? "") === branch) && (skillId === undefined || s.id === skillId),
	);
	if (view === "skills") return page(matches.map(summary));
	if (view === "progress") return page(matches.map((s) => ({ ...summary(s), progress: skills[s.id] ?? null })));
	check(view === "concepts", "Choose a valid curriculum view.");
	function* concepts() {
		for (const skill of matches)
			for (const concept of skill.concepts) {
				if (conceptId === undefined || concept.id === conceptId)
					yield { skillId: skill.id, ...concept, dueAtEpochMs: reviews[concept.id]?.due ?? null };
			}
	}
	return page(concepts());
}
