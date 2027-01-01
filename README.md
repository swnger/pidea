# Pidea

**Learn a little. Remember more.**

Pidea is an open-source tutor for **Pi Roam**. Pick a subject and a time, and your tutor starts a private conversation with one question. It waits for your answer, helps you work through the tricky part, and brings the idea back when you're likely to need a refresher.

[Installation](#installation) · [First lesson](#your-first-lesson) · [Learner guide](docs/learning.md) · [Development](#development) · [MIT license](LICENSE)

![Pidea’s Today screen showing a five-minute System Design lesson about the difference between replication and backups](docs/today.png)

## What a lesson feels like

> **Tutor** · Two servers hold copies of the same data. If someone deletes an order by mistake, can the second copy always bring it back?
>
> **You** · I'd expect so. Isn't that why we keep a copy?
>
> **Tutor** · A second copy helps if a server fails. Now imagine the first server treats the deletion as a valid change. What would it send to the second server?

You can ask for a hint, try a harder example, or say “just tell me.” When you stop, the lesson stops.

- **Five minutes a day, shared across courses.** Pidea estimates active study time. Time spent waiting for a reply doesn't count. Miss a day and there's no backlog.
- **One question at a time.** Opt in to scheduled lessons or start one yourself. An unanswered question blocks the next opening, even across courses.
- **Two kinds of progress.** Your tutor assesses how independently you can apply a skill. [FSRS](https://github.com/open-spaced-repetition/ts-fsrs) separately schedules recall practice for individual concepts.
- **A private chat for each course.** Switch between tutors and course builders with **Chats**. Your progress lives in Roam, so you can replace a tutor without starting over.

## Installation

Pidea is a development preview. You'll need a running Pi Roam instance, permission to install plugins and create private sessions in Global, and a model that supports tool calls. Tested with Pi Roam 1.12.0 and Node.js 26.15.1.

Install from GitHub using the Pi Roam CLI:

```sh
pi-roam plugin install git:github.com/swnger/pidea
```

Review the source before confirming. Pidea uses your existing Roam model and storage. You don't need a separate database, scheduler, or AI account.

<details>
<summary>Install from a local checkout instead</summary>

```sh
git clone https://github.com/swnger/pidea.git
cd pidea
npm ci --ignore-scripts
npm run check
pi-roam plugin install "$PWD"
```

Keep the checkout in place. Roam loads the plugin from that directory. The server loads `ts-fsrs` as an external Node dependency, so installing or changing it may require a restart.

</details>

## Your first lesson

1. Open **Pidea** from Roam Home or use **Switch app** in the command palette.
2. Select **Choose a course**. Preview [System Design](courses/system-design.json) or [Everyday Spanish](courses/spanish.json), choose a target, and enroll.
3. Select **Create private tutor**, then **Start placement**. Answer at your own pace. Placement can span several days.
4. If you'd like your tutor to start the conversation, open **Settings**, check your time zone and study days, then select **Enable scheduled lessons**.

Scheduling is off by default. Once enabled, your Pi must be running at lesson time, but your browser can be closed. The question arrives in Roam; device notifications are separate.

## Build a course around your goal

In **Courses → New course → Build your own**, describe what you want to be able to do. For example:

> I'm visiting Madrid next month. Help me order food, explain a dietary restriction, and ask someone to repeat themselves when I miss a word.

Each draft has a dedicated **Course Builder**. Give it references to research, refine the plan in chat, and preview the curriculum before enrolling. Enrollment opens a fresh tutor conversation without the research history.

Already studying? Use **Courses → Details → Edit course**. Your lessons continue while you work on one unpublished draft. Applying it keeps your tutor and carries over progress for skills and concepts whose IDs stay the same. Discarding it leaves the course untouched.

See the [learner guide](docs/learning.md) for scheduling, editing, recovery, and uninstall instructions.

## Privacy and permissions

Progress, drafts, and attempts are stored per learner on your Pi. Conversations follow Roam's ordinary sharing and administrator rules. Your configured model provider may receive course material, progress summaries, and replies. Scheduled lessons can incur model costs.

**Lesson tutors** are limited to Pidea tools. **Course Builders** have the same permissions as ordinary Roam sessions, including file, terminal, and network access where enabled. Review those permissions before sharing private material. Scheduled lessons never invoke the builder.

## Development

The model teaches and assesses. A deterministic TypeScript engine plans activities, accounts for study time, and schedules reviews. Both bundled courses use the same [JSON course format](docs/course-format.md).

From a checkout with dependencies installed:

```sh
npm run check      # TypeScript, Biome, and Roam plugin checks
npm test           # Learning engine, persistence, delivery, and worker tests
npm run test:page  # Desktop and mobile Chromium tests
```

Set `CHROMIUM_BIN` if Chromium isn't detected automatically. Tests use disposable Roam instances and scripted models, not your personal schedule. See the [development guide](docs/development.md) for architecture and test coverage, the [design brief](IMPLEMENTATION.md) for product decisions, and the [changelog](CHANGELOG.md) for recent changes.

## License and credits

Pidea is released under the [MIT License](LICENSE). Its teaching approach draws on Jane Street's [Socratic Tutor](https://github.com/janestreet/agent_skills/tree/HEAD/socratic-tutor). See [third-party notices](THIRD_PARTY_NOTICES.md) for attribution and licenses.
