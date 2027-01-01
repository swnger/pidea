# Learning with Pidea

[Install Pidea](../README.md#installation) · [Course format](course-format.md)

## First lesson

1. Open **Pidea** from Home or **Switch app** in the command palette. Your default app stays unchanged.
2. **Choose a course** → preview System Design or Everyday Spanish → choose a target → **Enroll in course**. For a different subject, enter a goal under **Build your own**, and review the proposed course before enrolling.
3. For a starter course, create a private tutor from enrollment or Today. Enrolling a draft creates its **Tutor · <course title>** session automatically. **Chats** opens your only conversation directly or groups conversations by tutor and builder. Each course row also has its own shortcut. If no model is configured, select one in the session.
4. **Start placement**. Answer one question at a time. Placement can span days; untested skills remain unassessed. Choose your own focus in the course's skill map.
5. In **Settings**, confirm your time zone, time, study days, daily minutes and recall target. Scheduling is **off** until you select **Enable scheduled lessons**. Roam must be running to deliver a question; the browser can be closed. This is delivery in Roam, not a push notification.

Five minutes is the suggested **total** per day. Allocations are relative shares of that time; `0` is automatic. Small budgets rotate across courses. Estimates count activities, not time spent waiting for a reply. Only the opening is proactive. Ask to keep going if you want more.

After setup, you can learn entirely in chat. Try “why this question?”, “hint”, “just tell me”, “review only”, “show my progress”, “pause delivery” or “resume”. A course pause, stopping today and pausing all scheduled lessons are different controls.

## Finding your chats

Pidea creates a private **Pidea** project under Global the first time you create a tutor or builder. You can rename the project. Its ID is saved per learner, so another project with the same name is never used. Roam requires a start folder for the project (`~/.pidea/<person-id>` on This device). Pidea starts each new chat with its own scratch location, not the plugin checkout.

For chats from earlier versions, choose **Settings → Learning chats → Move chats to Pidea**. This option appears when you have a linked session in Global. It moves existing sessions, keeping their names, history, models and working locations. Pidea skips shared sessions, sessions without the original `Pidea · ` prefix, and moves that Roam says could cost access or settings. The command can be repeated safely. Chats in other projects and disconnected conversations are left alone.

If you archive the project, restore it in Roam. If you permanently delete it, new chats get a new project; deletion cannot be undone by Pidea. Learning progress lives separately from the project. Keep the project private and directly under Global.

## Research with the Course Builder

**Courses → New course → Build your own** opens a private session in your learning project. Give it your goal and any relevant URLs, repository names or absolute paths. For example: “Use the PostgreSQL documentation and my notes in `/path/to/notes` to plan a course on replication. Cite the references you used.” Review the proposed course or choose **Refine in Course Builder** before enrolling.

**Courses → Drafts** lists each saved proposal with its title, first goal and a **Preview** button. Pending requests show the goal until the builder returns a proposal. **New course** is always available, even while the builder is working. Each draft has a **Builder · <topic>** conversation. You can research different courses in parallel. **Open Course Builder** returns to the selected draft’s conversation. Refinements use the same session and update only that curriculum.

Enrollment starts a fresh tutor from the approved curriculum, without the research transcript. Enrollment and discard both disconnect the draft’s builder and ask Roam to archive it. If an archive fails, check your sessions in Roam. Older drafts keep their saved curriculum and get dedicated builders when you open their builder or ask for a refinement. Pidea leaves the old shared chat intact for reference.

The builder inherits ordinary Roam session permissions, **not** a read-only sandbox. It can use the native terminal, files and other tools when enabled. Access to websites and repositories depends on the machine’s network, installed commands and credentials. Check those permissions before using private material. No dedicated search plugin or additional credentials are required by Pidea. Scheduled lessons never invoke the builder.

## Editing while learning

Under **Courses → Details → Edit course**, tell the builder what you want to change. It starts with a copy of the enrolled curriculum. Lessons, assessments and reviews continue against the current course. Return via **Open builder** to keep working on the same unpublished draft.

- **Preview changes → Apply changes** updates the curriculum in place. Finish or skip a pending question in that course first. The tutor, time allocation, placement and schedule stay in place. Progress and FSRS cards carry over by skill and concept ID, including work done while editing. A new ID starts fresh; removed IDs lose their active progress. Check the preview before applying.
- **Discard changes** leaves your course and progress alone. Both actions retire the editing builder and request that Roam archive it.

Pidea keeps one unpublished edit per course, not a version history. For a history of curriculum files, track the course JSON separately in Git. Pidea does not automatically sync profiles with Git.

## Managing a course

Under **Courses → Details**, choose a course. Pausing preserves everything. Both actions below require confirmation:

- **Restart course** clears placement, focus, progress, review history and attempts for that course. It creates a new private conversation and keeps the course, target, time allocation and pause setting.
- **Delete course** removes the enrollment, its progress and any attached unpublished edit. You can enroll again from the catalog for a bundled course. Save a separate copy of a custom curriculum if you want to use it again.

Both disconnect the old tutor and request that Roam archive its chat. Archiving is reversible in Roam, **not** a permanent transcript deletion. Restoring a chat does not restore Pidea progress or reconnect the tutor. If archiving fails, the app reports it; archive the disconnected session manually. Time already spent still counts today. Removing the last course tutor switches scheduling off.

Upgrading from a shared tutor? A single existing enrollment keeps its private tutor; multiple existing enrollments need individual tutors. The old shared transcript is not copied into new lessons. Only one question is pending across all courses at a time.

## Understanding progress

The tutor judges **mastery** from 0 (unaware) to 5 (can teach and handle edge cases). Level 4 means independent application. FSRS separately schedules **recall** for each concept. The default 90% is a scheduling target, not a measured score. Skipping, waiting or receiving an explanation alone does not count as a failed review.

## Privacy and recovery

- Profiles, attempts and drafts are stored in Roam's server data, per signed-in person. The plugin does not keep a second transcript. The normal Roam transcript is still present. Keep the tutor private; Roam's ordinary administrator and sharing rules apply.
- Your configured model provider can receive learning material, progress summaries and replies. Scheduled lessons use its tokens and may incur costs. Pidea limits tool calls in a lesson tutor’s main conversation to tutoring; use another conversation for general work.
- Already waiting? Open the existing question. An unanswered activity blocks new deliveries. After downtime, the runner considers only the current study date, never a backlog.
- If delivery cannot be confirmed, check the chat before skipping. An interrupted or uncooperative model may leave an activity without a visible question. Ask to resume, or skip it and start manually. For an unavailable session, restore it in Roam or use **Courses → Details → Replace tutor**. Replacement keeps learning state, invalidates the previous binding and requires fresh scheduling consent.
- To uninstall, pause delivery first. Run `pi-roam plugin sources` then `pi-roam plugin remove <source>` using the listed source. Removing the plugin does not erase its data or your tutor transcript.
