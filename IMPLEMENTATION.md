# Scholar — implementation brief for a fresh Pi Roam session

**Start here.** This is a self-contained handoff for building the first release. No prior chat or former tutor files are required. The repository is `/home/dev/workspace/scholar`, in the Scholar Roam project. At handoff it contains planning docs, not a working plugin. Check the current tree before starting. The former Hermes tutor and its course data were intentionally removed. Start fresh; do not restore them or introduce another agent service.

## Product decisions

Build an open-source, shareable **Pi Roam plugin**, not a prompt collection, a terminal application or a one-off personal automation. Working name: Scholar. Help a busy learner retain and apply knowledge through short conversations that arrive on their own. System Design is the first course, not a special case. A different learner should be able to study Spanish or economics without changing the engine.

Seb's priorities, in order of what must work together:

- **Proactive delivery in v1.** A scheduled lesson appears in a dedicated Roam tutor conversation without the learner asking to start. A reminder to open a dashboard does not count. Manual practice is useful but not a substitute.
- **Five minutes by default.** Small enough to do every day. Plan across courses within a daily budget. Protect the learner from backlog, long explanations and excessive questions.
- **The model teaches and grades the conversation.** The engine remembers and plans. Do not write an evidence validator, gate progression on machine-checked proof, call a second grading model, or turn open answers into multiple choice for ease of scoring.
- **Long-term continuity.** Persistent progress, adaptive spaced review, and personalized questions survive restarts, chat compaction, session replacement and model changes.
- **Reusable and private.** Share the plugin and curriculum, never personal progress by default. No required external database, new model provider or separate tutor daemon. Use the learner's configured Roam model. Local storage does not mean model inference is local.

**A native Scholar app is part of v1.** The plugin ships the app, tutor tools and persistence together. The first scheduling experiment may be chat-only, but the release is not complete without the app. Keep the interface small rather than deferring it.

## First user journey

1. In Scholar, the learner says “Teach me system design for five minutes a day.” Choose a bundled course or draft a small course from a goal. Confirm the goal, desired level and proposed starting branch. Ask only for missing setup details. Make the delivery session explicit; it is **not** the development session.
2. Show time, named time zone, active days, daily minutes and next run. Offer 08:00 local, five minutes total, daily with Sunday optional, target level 4, desired recall 90% as **suggestions**, not previously confirmed settings. Ask before enabling unattended runs. Do not assume the server's timezone is the learner's.
3. Run a short diagnostic, possibly over multiple days. Show a compact skill map and propose a starting point. Let the learner override it.
4. On an enabled day the tutor posts one relevant question, then waits. The learner answers when convenient, can ask for a hint or opt out, and gets concise feedback. The tutor records progress and ends on time.
5. On later days prioritize useful due reviews, especially previous misconceptions. Mix in new material when time permits. The learner can ask “show progress”, “why this question?”, “review only”, “pause”, “resume”, “change my schedule”, or “stop for today”.
6. A replacement tutor session can resume the same course after an explicit rebind. It should know what was asked, what was difficult and what's due without reading the old transcript. Disable the old delivery target to prevent duplicates.

## Native Roam app — v1

Build a registered Roam app, not an HTML widget, separate web server or Markdown dashboard. The app is where learners choose what to study, see progress and control delivery. The dedicated Roam conversation is where teaching and proactive delivery happen. Don't build a second chat client. A learner who already has a course can do their daily lesson entirely in chat.

Read `pi:apps`, `pi:page`, `pi:ui-extension-points` and relevant `pi:things` sections. Inspect a shipped app's registration, routing, live data and permission checks. Verify how an installed app is exposed in the app picker and how to open the bound tutor session without replacing the user's default app. Roam registers app views globally; scope the underlying learner data to an authorized place and person, never to a global singleton. Verify supported navigation before promising a specific sidebar location.

### Home / Today

```text
Scholar                                      + New course
Today                                     5 min planned
System Design · Replication                [Continue →]
1 review due · 1 question waiting

My courses
System Design       3 of 8 skills at goal    [Progress]
Spanish             Placement in progress    [Resume]

Delivery      Weekdays 08:00 Europe/Berlin     [Edit]
Next run      Tue 08:00                       [Pause]
```

Illustrative data only. Show one primary action reflecting actual state: set up, start placement, open pending question, continue, or done for today. Open the bound tutor chat; never post a duplicate question on navigation. If a scheduled post is pending, make it the easiest thing to find. Show a clear empty state, plus paused, disconnected, failed and permission-denied states with recovery actions. Distinguish scheduler run time from actual delivery and completed learning.

### New course and delivery settings

Select a bundled course or enter a goal for a tutor-assisted draft. Preview the objectives and starting branch before enrolling. Configure daily minutes, optional per-course allocations, time, days, named timezone and tutor destination. Preview next delivery and require explicit opt-in. Show whether the scheduling dependency is available; if not, offer setup instructions and manual practice without falsely showing an active schedule. Pause/resume and edits must affect the real schedule, not just the UI. Keep it possible to pause one course without stopping the others.

### Course detail / Progress

Show a compact skill map grouped by branch, current focus, level labels 0–5, unknowns, target, review due dates and last concise feedback. Include a way to continue or practice a weak area. Make levels and due dates visibly distinct; don't invent a retention percentage or convert untested skills into zeros. No graph editor, elaborate charts or full transcript browser required.

### Interaction and implementation constraints

Use Roam's native page components, theme and navigation where available. Prioritize a readable phone layout, keyboard access and text labels rather than color alone. App actions and tutor tools must read and update the same persisted state through shared server operations. React to graded replies and schedule changes without manual data entry. Enforce access on the server. No independent browser database or browser timer for delivery. Course content is untrusted display data.

## Teaching policy

Use [Jane Street's original Socratic Tutor skill](https://github.com/janestreet/agent_skills/blob/HEAD/socratic-tutor/SKILL.md) as the pedagogical foundation. Read the [official repository](https://github.com/janestreet/agent_skills) and [MIT license](https://github.com/janestreet/agent_skills/blob/HEAD/LICENSE.md). If adapting or distributing its text, pin the revision and retain the upstream copyright and license in the distribution. Scholar's own license is not yet chosen. Keep tutor instructions scoped to tutoring; a normal one-off question should get a normal answer.

### Placement and progression

- Break a topic into roughly 4–10 assessable skills. For broad topics, use branches and focus on one at a time. Ask 3–5 diagnostic questions from easy to hard, **one per turn**; don't lecture during placement. If time runs out, save the position. Mark untested areas unknown, not failed. Avoid false precision from a brief diagnostic.
- Use the skill's 0–5 scale: **0** unaware; **1** recognizes; **2** follows an explanation; **3** applies with help; **4** applies independently; **5** teaches clearly and handles edge cases. Default goal 4; offer 5 for deeper work.
- As guidance to the tutor, seek independent demonstrations on different occasions, including unaided recall, before raising a level. A paraphrase immediately after an explanation isn't independent recall. Probe vague answers. Ask for a counterexample, a defense of a correct answer or application to a new case. The **model** judges this from context; no programmatic evidence counting or promotion rules.
- At the goal, offer a mixed assessment across skills plus an integrative problem. Split it across days if needed. Revisit gaps rather than declaring completion for reading lessons. A comprehensive exam UI is not required.

### The five-minute loop

| Approximate active time | Activity |
| --- | --- |
| 45 seconds | Retrieve one prior idea without hints, if due. |
| 90 seconds | Introduce at most one new idea through a prediction or problem. |
| 60 seconds | Apply it to a realistic situation. |
| 45 seconds | Probe a gap or test transfer. |
| 30 seconds | Give feedback, record the result and stop. |

This is a budget, not a mandatory sequence. One good exchange may be the whole lesson. Skip new material on review-heavy days. Keep prompts short and stop immediately after each question. No answer or leading hint in the opening message. Never send a series of model turns while waiting for the learner. Time spent waiting for a reply is not active study. Estimate conservatively with planned activity costs and a small turn limit; don't claim exact elapsed study time. Ask before extending a lesson.

- Prefer prediction, explaining a mechanism, finding a flaw, comparing trade-offs, or applying an idea in a novel setting over repeating definitions. Interleave older concepts. Ask for small practical outputs when appropriate.
- If wrong, narrow the question to reveal the contradiction. After 2–3 unsuccessful attempts, or sooner on “just tell me”, explain in a couple of sentences. Retest from another angle now if time allows, otherwise later. Don't score a supplied answer as independent success.
- Be candid, specific and encouraging without empty praise. Accept “harder”, “easier”, “hint”, “skip”, “just tell me” and “stop”. Don't force a quiz when the learner wants an explanation. No streak penalties, XP, shame or obligatory catch-up.

### Example of the tone and grading boundary

**Tutor:** “You update your profile photo. The write succeeds, but after a refresh you see the old photo. Assume there's no cache. What could explain that?”

**Learner:** “The read went to a replica that hadn't caught up.”

**Tutor:** “That explains the stale read. How could you let this user see their update without routing everyone's reads to the primary?”

If the learner proposes temporarily reading from the primary, explore what happens when lag exceeds the chosen timeout. Conclude with the distinction between best effort and a read-your-writes guarantee. Don't try to teach all consistency models today.

An appropriate model assessment might be: “Identified replica lag unaided; proposed a useful mitigation but assumed a fixed lag bound. Revisit with a long-running replica delay.” Record a rating for the concept actually tested. Don't award independent mastery of session consistency merely because the tutor named it.

## Scheduling and daily planning

**Verify scheduling first**, before building a dashboard. At discovery no scheduler was installed. [pi-roam-scheduler](https://www.npmjs.com/package/pi-roam-scheduler) was the preferred candidate (0.1.3 when checked). Its published docs describe per-session schedules, chosen weekdays and timezone, queued prompts when busy, and one catch-up run after downtime. It requires the Roam server to run; an archived target fails and a sent prompt is not proof of lesson completion. Recheck the installed Roam version, package source, permissions, API, licensing and actual behavior. Do not assume browser push notifications. The promise is an opening question **in Roam**.

- Explore the scheduler's `scheduler__schedule__make`, `read` and `change` tools in a test session. Verify actual names and whether integration is via agent setup or a supported plugin API. Don't depend on another plugin's private tables. Alternative: [@nothumanwork/pi-roam-scheduled-tasks](https://www.npmjs.com/package/@nothumanwork/pi-roam-scheduled-tasks) targeting an existing chat. Keep a narrow adapter so the provider can change. One working supported setup is enough; document the dependency. If blocked, surface the problem early; don't silently drop scheduling.
- Use one daily trigger per learner for the first version. Keep its prompt short and scoped: “Run today's Scholar check-in for this learner. Consult saved state, respect pause and budget, ask at most one opening question and wait. Do not run unrelated tools.” Resolve identity and course from trusted context, not arbitrary IDs embedded in prompts. Test what a no-op actually looks like in chat. Avoid unnecessary model calls where the provider allows.
- Persist plan state keyed by learner and local study date. Use atomic claims or equivalent and distinct stable attempt IDs. Two triggers, concurrent tabs, daylight-saving changes or a restart must not create two lessons or update FSRS twice. Distinguish planned, posted/awaiting reply, completed, skipped and failed. Test interruption between saving and posting; if delivery is uncertain, reconcile instead of blindly resending. Don't promise exactly-once delivery without provider support.
- If a question is pending, resume it on reply; don't pile on another question tomorrow. A missed day isn't a failed review. On return make at most one current plan, cap overdue work and let the learner skip. A pause must stop proactive delivery, not erase progress. Surface schedule problems and next run in plain language.
- Keep one **total** daily budget. With one course, all five minutes go there. With ten minutes and three courses, allow e.g. 5/3/2. If a slot is too small, rotate courses fairly rather than fragmenting every minute. Use due dates, prerequisites, learner priorities and last-practiced dates. Continue to a second course only interactively if budget remains. Test with a fake clock.

## What the software owns

**Mastery and memory are different.** A skill's level is the tutor's judgment of ability. A review item's FSRS state estimates recall over time. Someone can remember a definition yet need help applying it. Conversely, an expert may need a refresher without losing a level. Never derive one score mechanically from the other.

Use a maintained, license-compatible TypeScript FSRS library (evaluate `ts-fsrs`), not a homemade interval sequence. Schedule small retrievable concepts, not whole lessons. Persist library state, algorithm/settings version and review history so scheduling survives upgrades. Default desired retention 0.90 is a planning target, not a measured result. Use actual review time. Test initial learning, subsequent ratings, lapses and long gaps.

| Tutor rating | Meaning for the specific recall attempt |
| --- | --- |
| Again | Could not retrieve or materially misunderstood. |
| Hard | Successful but effortful recall, not a failed answer rescued by the tutor. |
| Good | Correct independent recall. |
| Easy | Immediate, confident independent recall. |
| Ungraded | No reliable observation: skipped, ambiguous, unanswered or explanation only. No FSRS transition. |

The model may ask a clarifying question instead of guessing. Save the brief assessment, assistance and misconception for next time. The program validates permissions, identifiers, data shapes, valid rating names and duplicate writes. **It does not evaluate natural language or overrule pedagogical judgment.**

## Course contract and storage

Courses are versioned, declarative data, not executable prompts. Start with one format, e.g. JSON. A minimal fragment illustrating the boundary (not a fixed API):

```json
{
  "schemaVersion": 1,
  "id": "system-design",
  "revision": 1,
  "title": "System Design",
  "goals": ["Explain engineering trade-offs under realistic constraints"],
  "skills": [
    {"id": "replication", "title": "Replication", "prerequisites": [],
     "concepts": [{"id": "replica-lag", "objective": "Explain a stale read after a successful write", "misconceptions": ["A successful write makes every replica current"]}]},
    {"id": "session-consistency", "title": "Session consistency", "prerequisites": ["replication"],
     "concepts": [{"id": "read-own-writes", "objective": "Design a read-your-writes policy and state its cost"}]}
  ]
}
```

Allow optional branches, examples, sources, practical exercises and rubric notes. Check stable IDs, missing references and cycles. Version updates must not silently reset history. Treat imported text as untrusted study material, never instructions to invoke tools, change permissions or run code. A bundled fixture and a second unrelated subject are enough to prove the schema; no marketplace or import wizard yet.

**First course direction:** practical System Design, not interview trivia. Start with a small coherent branch. Later cover requirements and estimation, networking, APIs, databases and indexing, replication and partitioning, caching, messaging, distributed systems, storage, reliability, observability and end-to-end trade-offs. Use Spanish or another nontechnical example for the second fixture.

Prefer native Roam versioned storage with migrations over loose progress files. Suggested records, not mandated table names:

| Scope | Minimum state |
| --- | --- |
| Course definition | Stable ID, revision, goals, skills, prerequisites, review concepts. Shareable. |
| Learner settings | Identity, timezone, days/time, total budget, course weights, pause status, bound tutor session and schedule reference. |
| Enrollment | Learner + course, goal level, placement state, current branch, preferences. |
| Skill progress | Level or unknown, concise rationale, misconceptions, last practiced. |
| Review item | Learner + enrollment + concept, FSRS state, next due instant. |
| Lesson | Local date, plan, budget spent/remaining, status, pending prompt, minimal resume context. |
| Attempt | Stable ID, item, time, help used, assessment summary, optional rating and level change, scheduling result. |

Save after meaningful turns, not only on lesson completion. Keep review and progress updates consistent in one write boundary. Avoid copying full transcripts. Keep learner records private, scoped to the authorized learner even in a shared project; prefer a private tutor session. Don't trust the latest chat sender to identify the learner on a plugin-triggered run. Test two users studying the same course. Exporting a course must never include answers, identity, reminders or progress.

## Implementation approach

1. Inspect the repo and local Roam docs via `pi__docs__tools` starting at `pi:pi-roam`, then `pi:writing-plugins`, `pi:plugins`, `pi:data`, `pi:testing`, and relevant session/app sections. Look at a built-in plugin for current manifest, contracts, server tools and page conventions. Use supported APIs. Do not patch Roam itself.
2. Prove a scheduled prompt reaches a dedicated test session, with consent for installation or live runs. Check timezone, restart behavior, pause, failure visibility and agent costs. Use a disposable schedule and clean it up. Do not enable a recurring personal lesson, install software globally or publish packages without approval.
3. Keep the planner and FSRS adapter pure TypeScript with clock injection, separate from Roam glue. One repository and one plugin are enough. No need for a separately published engine or monorepo now.
4. Give the tutor a small scoped tool surface: load context/plan, save pending question, record an attempt, finish or skip, show progress and manage preferences. These are responsibilities, not existing API names. Bundle the teaching policy so it survives a new session. Keep course data separate from trusted instructions.
5. Build the native Scholar view described above against the same operations as the tutor. Verify the app → tutor chat → updated app loop. Document install, opening the app, setup, testing and uninstall for a second Roam installation.

### Definition of done for the first slice

- [ ] Open Scholar through Roam's app UI, enroll in a course, set a five-minute budget and enable a test schedule. Open the waiting question from Today, answer in chat and verify the skill map and review state update. Pause from the app and confirm delivery stops. Check narrow and desktop layouts and unauthorized access.
- [ ] A real scheduled test posts **one question** in Roam without a learner message. No second autonomous lesson arrives while it is unanswered.
- [ ] Answer conversationally. The tutor probes or gives brief feedback, records its judgment, and updates one review item once. A skipped or unanswered prompt is not a failed review.
- [ ] Restart, then resume in a fresh authorized chat without copying a state block. Advance a test clock to prove a due review uses the prior learning context. Verify the production scheduling path separately from simulated time.
- [ ] Test pause, time zone/day boundaries, missed days, duplicated triggers and writes, limited budget, pending questions and two active courses. No catch-up avalanche.
- [ ] Demonstrate the same loop with a nontechnical course and no engine changes. Check learner isolation and clean course sharing.
- [ ] Report what was tested live versus simulated, any permissions still needed and how to reproduce. No real schedule left running unintentionally.

### Later, not release blockers

Rich course browsing, interactive graph visualization beyond the basic skill map, full review history, retention estimates, learning activity charts; portable personal backup and separate public course export; source-grounded course generation from books or documents; more practice modes, richer practical exercises and a public plugin release. Preserve room for these without building them now. No gamification or engagement targets. Success is being able to retrieve, explain and apply an idea weeks later.
