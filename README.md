# Scholar

A shareable Pi Roam plugin for short, proactive lessons on any subject. System Design is the first example, not built into the engine.

**Starting implementation in a fresh session?** Read the [full implementation brief](IMPLEMENTATION.md) first. It includes the product decisions, tutor behavior, scheduling requirements, data model, examples and acceptance tests. This README is the short overview.

## First release

- Ship a native Scholar Roam app in v1: Today, course setup, a compact skill map and scheduling controls. Open the dedicated tutor chat for lessons; show progress from that same state in the app.
- Configure a daily time, timezone, days and a five-minute default daily budget. Split the budget across active courses. Plan for one short exchange per available slot, prioritizing due reviews.
- Scheduling is required at launch. First integration to verify: `pi-roam-scheduler` targeting a dedicated learner session. Send one opening question and wait. Never stack unanswered questions, replay a backlog or award credit for delivery. Support pause and resume.
- Tutor: ask one question at a time, probe reasoning, offer a hint or a direct explanation when requested. Finish with concise feedback. Stop at the budget unless the learner asks to continue.
- The model grades the conversation and records a brief reason, any help used and a review rating. If unclear, ask a follow-up or leave ungraded. No automated evidence validator or second grader.
- Plugin: persist per-learner course state, pending question, attempts and next review dates across sessions. Use FSRS for review timing, not assessment. Keep personal data out of shareable course definitions.

## First end-to-end test

Schedule a question in a test session, answer it, save the tutor's assessment, restart, then deliver a due review using the saved state. Verify duplicate triggers, missed days and unanswered questions do not create extra work. Repeat with a second subject without changing code.

Defer advanced analytics, course marketplaces, multiple tutor modes and elaborate mastery rules. No live schedule or plugin installed yet.

Teaching reference: [Jane Street Socratic Tutor](https://github.com/janestreet/agent_skills/tree/HEAD/socratic-tutor). Include the upstream MIT notice if adapting the skill text.
