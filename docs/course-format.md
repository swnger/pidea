# Course format, version 1

A course describes capabilities, not a script or a learner. Choose the number of skills, concepts and branches to fit the learner’s goals, prior knowledge, desired depth and available time. Use [System Design](../courses/system-design.json) and [Everyday Spanish](../courses/spanish.json) as working examples.

```json
{
  "schemaVersion": 1,
  "id": "drawing",
  "revision": 1,
  "title": "Drawing from observation",
  "goals": ["Use negative space to judge proportions."],
  "skills": [{
    "id": "proportion",
    "title": "Compare shapes",
    "branch": "Observation",
    "prerequisites": [],
    "concepts": [{
      "id": "negative-space",
      "objective": "Use the gap between a cup and its handle to check the drawing.",
      "misconceptions": ["Only the outer contour carries information."]
    }]
  }]
}
```

`engine/courses.ts` is the validator. IDs are stable lowercase slugs, beginning with a letter, at most 64 characters. Skill IDs and concept IDs must each be unique across the course. Prerequisites refer to skill IDs and cannot form cycles. Branch labels and lists of common misconceptions are optional. A misconception here describes a possible error, never an actual learner's response.

A concept should be small enough to retrieve in a short exchange and transferable enough to test in a new situation. Pidea schedules concepts, not whole courses. The tutor chooses the example.

Increase `revision` when publishing a changed fixture. This field is for the course file, not an in-app history. Existing enrollments retain their approved definition until the learner applies an edit. Preserve IDs for renames and reordering; give new or fundamentally changed objectives fresh IDs. Pidea matches mastery by skill ID and memory by concept ID when applying an edit. There is no automatic migration or public import wizard. To bundle a new fixture, add a JSON file in `courses/`, include it in `bundled` and extend the fixture tests. No changes to the planner, grader or FSRS adapter are needed. Never include personal answers, identity, schedules, model prompts or tool instructions in course data.

## Building large curricula

The initial request and each refinement can contain up to 20,000 characters. Start with `pidea__proposal` for a complete course or a valid first section. This replaces the draft. Use `pidea__patch` for subsequent sections: supply only changed goals, title, complete skills to add or replace by ID, and IDs to remove. A skill replacement includes all concepts to retain. Unchanged skills keep their order and new skills append. Each save validates the combined course, so add prerequisites first or in the same patch. A rejected patch changes nothing.

For larger drafts `pidea__context` returns a summary with skill counts by branch. Use `pidea__read_skills` with a branch label or skill ID for details, following `nextOffset` until null. An empty branch label selects unlabelled skills.

A course must fit in 2,000,000 serialized JSON characters. There is no separate count limit on skills, concepts or prerequisites. Include 1–10 goals, at least one skill and at least one concept per skill. Each concept may list up to five misconceptions.
