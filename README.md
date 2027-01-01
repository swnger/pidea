# Pidea

*Learn a little. Remember more.*

I wanted a tutor that would check back a week later to see if I could still use what I’d learned.

Pidea is a plugin for Pi Roam that does this in a private chat. Here’s what a lesson on database replication might look like:

![Pidea asking whether a second copy of a database can recover an order deleted by mistake](docs/today.png)

If you say “Yes, that's why we keep a copy,” the tutor might ask what happens when the deletion gets copied too. You can reason it through, ask for a hint, or just ask for the explanation.

The name is a play on *Pi*, *idea*, and the Greek *paideia* (παιδεία), a word for education and upbringing.

## Installation

```sh
pi-roam plugin install git:github.com/swnger/pidea
```

This is a development preview, tested with Pi Roam 1.12.0 and Node.js 26.15.1. You'll need permission to install plugins and create a private project under Global and sessions inside it. Pidea uses the model you've configured in Roam. It needs to support tool calls.

Open **Pidea** from Roam Home, choose [System Design](courses/system-design.json) or [Everyday Spanish](courses/spanish.json), and enroll. Select **Create private tutor**, then **Start placement**. The first few questions help the tutor work out where to start.

Your tutors and builders live in a private **Pidea** project in the Roam sidebar. If you have chats from an earlier version, choose **Settings → Move chats to Pidea** to bring them over.

## How often does it ask?

By default, you start each lesson. If you want the tutor to message you first, pick a time and study days in **Settings** and enable scheduled lessons. Your Pi needs to be running at that time. Your browser can be closed.

The default budget is five minutes a day **across all your courses**. It's an estimate of time spent studying, so you can put your phone down halfway through an answer. If Friday's question is still unanswered on Monday, it'll still be the only one waiting.

The tutor judges how well you can apply a skill. Pidea tracks recall separately, using [FSRS](https://github.com/open-spaced-repetition/ts-fsrs) to decide when to revisit individual concepts. Skipping a question doesn't count as forgetting the answer.

## Other subjects

Under **Courses → New course → Build your own**, tell the Course Builder what you want to learn. A specific situation gives it something to work with:

> I can order food in Spanish, but I get lost as soon as the waiter asks a follow-up question. Can we practise that?

You can give the builder links, a GitHub repository, or local notes to work from. It drafts a syllabus for you to review. Once you enroll, lessons start in a separate chat.

To change a course you're already taking, open **Courses → Details → Edit course**. You can keep studying while you work on the draft. When you apply it, skills and concepts that keep their IDs also keep their progress. The [learner guide](docs/learning.md) covers editing, scheduling, recovery, and uninstalling.

## Data and permissions

Roam stores your progress, drafts, and answers on your Pi. Its usual sharing and administrator rules apply. Your model provider may receive course material, progress summaries, and replies. Scheduled lessons use tokens even if you don't answer.

The **Course Builder** has the same access to files, the terminal, and the network as any other session on your Pi. Check those permissions before giving it private material. **Tutors** can only use Pidea tools. Scheduled lessons never run the builder.

## Development

```sh
git clone https://github.com/swnger/pidea.git
cd pidea
npm ci --ignore-scripts
npm run check      # TypeScript, Biome, and Roam plugin checks
npm test           # Engine, server, and worker tests
npm run test:page  # Desktop and mobile tests in Chromium
```

The tests use disposable Roam instances and scripted models. Set `CHROMIUM_BIN` if Chromium isn't detected automatically.

To run your checkout instead of the GitHub version, use `pi-roam plugin install "$PWD"` from the repository root. Keep the directory in place. Roam loads `ts-fsrs` as an external Node dependency, so changing it may require a restart.

The model asks questions and assesses answers. The [TypeScript engine](engine/) plans lessons and schedules reviews. Both bundled courses are [plain JSON](docs/course-format.md). See the [development notes](docs/development.md) for how the pieces fit together and the [changelog](CHANGELOG.md) for recent changes.

## Credits and license

Pidea adapts Jane Street's [Socratic Tutor](https://github.com/janestreet/agent_skills/tree/HEAD/socratic-tutor). See the [third-party notices](THIRD_PARTY_NOTICES.md) for details.

[MIT License](LICENSE)
