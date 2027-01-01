# Pidea

**Learn a little. Remember more.**

Pidea is a native Pi Roam app for short, conversational lessons. Choose a subject and a time. Your tutor opens with one question in a private Roam conversation, waits for your reply and adapts to your reasoning. A missed day doesn't add homework.

> A friend just changed their profile photo. The update succeeded, but refreshing the page sometimes brings back the old photo. With no cache involved, what might explain that?

You can ask for a hint, a smaller step, a harder example or a direct explanation. Say **stop for today** at any time. Pidea aims for kind, specific feedback, not praise for its own sake.

## Install from a checkout

This is a development preview, not a published npm release. Tested with Pi Roam 1.12.0 and Node.js 26.15.1. You need a running Pi, owner permission to install plugins, permission to create sessions in Global, and a Roam model that supports tools. Configure your default model first.

From the repository root:

```sh
npm ci --ignore-scripts
npm run check
pi-roam plugin install "$PWD"
```

Review the proposed source before accepting. If Roam asks for a restart, arrange it when no work will be interrupted. The server loads `ts-fsrs` as an external Node dependency; changes to its installation can require a restart. Keep the checkout in place. No separate scheduler, AI service or database is required.

## First lesson

1. Open **Pidea** from Home or **Switch app** in the command palette. Your default app stays unchanged.
2. **Choose a course** → preview System Design or Everyday Spanish → choose a target → **Enroll in course**. For a different subject, create a private tutor, enter a goal under **Build your own**, and review the proposed course before enrolling.
3. For a starter course, create a private tutor from enrollment or Today. Enrolling a draft creates its **Pidea · Tutor · <course title>** session automatically. **Chats** opens your only conversation directly or groups conversations by tutor and builder. Each course row also has its own shortcut. If no model is configured, select one in the session.
4. **Start placement**. Answer one question at a time. Placement can span days; untested skills remain unassessed. Choose your own focus in the course's skill map.
5. In **Settings**, confirm your time zone, time, study days, daily minutes and recall target. Scheduling is **off** until you select **Enable scheduled lessons**. Roam must be running to deliver a question; the browser can be closed. This is delivery in Roam, not a push notification.

Five minutes is the suggested **total** per day. Allocations are relative shares of that time; `0` is automatic. Small budgets rotate across courses. Estimates count activities, not time spent waiting for a reply. Only the opening is proactive. Ask to keep going if you want more.

After setup, you can learn entirely in chat. Try “why this question?”, “hint”, “just tell me”, “review only”, “show my progress”, “pause delivery” or “resume”. A course pause, stopping today and pausing all scheduled lessons are different controls.

### Research with the Course Builder

**Courses → New course → Build your own** opens a private Global session. Give it your goal and any relevant URLs, repository names or absolute paths. For example: “Use the PostgreSQL documentation and my notes in `/path/to/notes` to plan a course on replication. Cite the references you used.” Review the proposed course or choose **Refine in Course Builder** before enrolling.

**Courses → Drafts** lists each saved proposal with its title, first goal and a **Preview** button. Pending requests show the goal until the builder returns a proposal. **New course** is always available, even while the builder is working. Each draft has a **Pidea · Builder · <topic>** conversation. You can research different courses in parallel. **Open Course Builder** returns to the selected draft’s conversation. Refinements use the same session and update only that curriculum.

Enrollment starts a fresh tutor from the approved curriculum, without the research transcript. Enrollment and discard both disconnect the draft’s builder and ask Roam to archive it. If an archive fails, check your sessions in Roam. Older drafts keep their saved curriculum and get dedicated builders when you open their builder or ask for a refinement. Pidea leaves the old shared chat intact for reference.

The builder inherits ordinary Roam session permissions, **not** a read-only sandbox. It can use the native terminal, files and other tools when enabled. Access to websites and repositories depends on the machine’s network, installed commands and credentials. Check those permissions before using private material. No dedicated search plugin or additional credentials are required by Pidea. Scheduled lessons never invoke the builder.

### Editing while learning

Under **Courses → Details → Edit course**, tell the builder what you want to change. It starts with a copy of the enrolled curriculum. Lessons, assessments and reviews continue against the current course. Return via **Open builder** to keep working on the same unpublished draft.

- **Preview changes → Apply changes** updates the curriculum in place. Finish or skip a pending question in that course first. The tutor, time allocation, placement and schedule stay in place. Progress and FSRS cards carry over by skill and concept ID, including work done while editing. A new ID starts fresh; removed IDs lose their active progress. Check the preview before applying.
- **Discard changes** leaves your course and progress alone. Both actions retire the editing builder and request that Roam archive it.

Pidea keeps one unpublished edit per course, not a version history. For a history of curriculum files, track the course JSON separately in Git. Pidea does not automatically sync profiles with Git.

### Managing a course

Under **Courses → Details**, choose a course. Pausing preserves everything. Both actions below require confirmation:

- **Restart course** clears placement, focus, progress, review history and attempts for that course. It creates a new private conversation and keeps the course, target, time allocation and pause setting.
- **Delete course** removes the enrollment, its progress and any attached unpublished edit. You can enroll again from the catalog for a bundled course. Save a separate copy of a custom curriculum if you want to use it again.

Both disconnect the old tutor and request that Roam archive its chat. Archiving is reversible in Roam, **not** a permanent transcript deletion. Restoring a chat does not restore Pidea progress or reconnect the tutor. If archiving fails, the app reports it; archive the disconnected session manually. Time already spent still counts today. Removing the last course tutor switches scheduling off.

Upgrading from a shared tutor? A single existing enrollment keeps its private tutor; multiple existing enrollments need individual tutors. The old shared transcript is not copied into new lessons. Only one question is pending across all courses at a time.

### Understanding progress

The tutor judges **mastery** from 0 (unaware) to 5 (can teach and handle edge cases). Level 4 means independent application. FSRS separately schedules **recall** for each concept. The default 90% is a scheduling target, not a measured score. Skipping, waiting or receiving an explanation alone does not count as a failed review.

## Privacy and recovery

- Profiles, attempts and drafts are stored in Roam's server data, per signed-in person. The plugin does not keep a second transcript. The normal Roam transcript is still present. Keep the tutor private; Roam's ordinary administrator and sharing rules apply.
- Your configured model provider can receive learning material, progress summaries and replies. Scheduled lessons use its tokens and may incur costs. Pidea limits tool calls in a lesson tutor’s main conversation to tutoring; use another conversation for general work.
- Already waiting? Open the existing question. An unanswered activity blocks new deliveries. After downtime, the runner considers only the current study date, never a backlog.
- If delivery cannot be confirmed, check the chat before skipping. An interrupted or uncooperative model may leave an activity without a visible question. Ask to resume, or skip it and start manually. For an unavailable session, restore it in Roam or use **Courses → Details → Replace tutor**. Replacement keeps learning state, invalidates the previous binding and requires fresh scheduling consent.
- To uninstall, pause delivery first. Run `pi-roam plugin sources` then `pi-roam plugin remove <source>` using the listed source. Removing the plugin does not erase its data or your tutor transcript.

## Development and verification

```sh
npm run check       # TypeScript, Biome and Roam plugin checks
npm test            # pure logic, isolated Roam server and scripted worker
npm run test:page  # native desktop and phone tests; set CHROMIUM_BIN if needed
```

Tests use disposable Roam instances, simulated dates and scripted models, not your personal schedule. See [development notes](docs/development.md) for what the tests prove, manual acceptance steps and remaining limitations. See [course format](docs/course-format.md) to understand the shareable JSON. [Implementation brief](IMPLEMENTATION.md) records the product decisions and acceptance criteria.

The name brings together Pi, idea and παιδεία (education and cultivation). Teaching draws on Jane Street’s [Socratic Tutor](https://github.com/janestreet/agent_skills). [MIT license](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md).
