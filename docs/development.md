# Developing Pidea

## Boundaries

- `engine/` is synchronous TypeScript. The caller supplies the clock. `plan` is a short preview, never a saved queue. The planner selects a retrievable concept; it does not write or grade the question. FSRS-7 uses explicit parameters and daily learning steps, without fuzz. Preserve the model version and card history when upgrading.
- `server.ts` admits signed-in people to `Profile` and workers to `Tutor`. Neither remote accepts a learner ID. A person has one profile per Pi, independent of the current project. Each course has a separate session binding. The course builder uses the empty course key. The server derives the allowed course from the calling session and filters context before sending it to the worker. Tutor calls and delivery recheck the session kind, privacy and the learner's Admin and Send access. Native administrator privileges are not a confidentiality boundary.
- `server/store.ts` keeps the current study state in one versioned JSON column per person. It includes immutable copies of enrolled course revisions, not pointers into mutable course files. Bindings and attempts live in separate tables. A confirmed reset clears only attempts for the selected course. The current delivery target is distinct from the full list of tutor bindings in the profile. A revision check, attempt insert, binding changes and the updated profile commit together. Existing deployed schemas require migrations, not in-place edits.
- `server/learning.ts` coordinates learner and tutor actions. `server/delivery.ts` watches the earliest indexed wake time. A due check claims one pending activity and request ID before sending a plugin-authored input to `SessionControl`. The tutor saves its question before speaking. A later check of final answers distinguishes a confirmed post from an uncertain send. No automatic resend on ambiguity. A denied or interrupted send may need manual recovery. A message already accepted by Roam cannot be recalled by a later pause.
- `worker.ts` contributes the teaching policy and tools only to bound sessions. A lesson tutor checks the input author: scheduled turns may read context and prepare a question, not grade or extend a lesson. The interactive Course Builder instead uses Roam’s normal session tools plus Pidea context and proposal. A draft request from the app is plugin-authored but initiated by the learner, never by the schedule. Prompts are guidance, not a second assessment system.
- `web.tsx` registers the app and a Home tile. `app/` renders the reactive profile, while `navigation.tsx` creates, opens and archives private sessions. Workspace creation and archival are separate from the profile transaction: create before restarting and archive only after a successful commit. A failed or interrupted edit can leave a disconnected session. The page's clock refreshes estimates only.

The small native runner was selected after inspecting `pi-roam-scheduler` 0.1.3 and `@nothumanwork/pi-roam-scheduled-tasks` 0.2.0. Both deliver general prompts. Pidea needs to check unanswered activities, budgets and course pauses **before** invoking the model. The first plugin's MIT runner informed the design; neither plugin is required.

## Test boundaries

`test/run.ts` stages the checkout under a temporary directory, with a link to dependencies. This keeps the test host's public contract sources outside the plugin root, as they are on an installed Pi. Pi Roam's plugin build disallows dynamic imports in bundled code, so `ts-fsrs` is declared in `chord.external` on the server. Never import it from a page component. The npm override for `ws` patches the development test host only, not a learner's installation of Pi Roam.

- Engine tests exercise both courses, placement, later reviews, memory lapses, missed days, allocation and DST gaps/folds. Times are supplied explicitly.
- The delivery integration test makes a due row on an isolated real Roam server and verifies a scripted question reaches a native session without a learner message. It submits the question and assessment through the worker contract separately, including a server restart, duplicate submission and replacement. The tutor harness independently exercises real tool calls with scripted model outputs and a worker restart.
- Chromium tests cover phone layout, navigation, enrollment, binding, reload, consent and reactive progress. The full-page test drives the worker contract, not a real inference provider.

These tests don't prove the quality of a live model's teaching, exactly-once visible posts across every crash, or a full wall-clock delivery on someone else's installation. They don't install a plugin on the development Pi.

## Manual acceptance, with explicit permission

Use a disposable Pi and a tool-capable model. Confirm the operator accepts model costs and unattended delivery. Enroll, finish placement, and check feedback. Use a fresh study day for the scheduled test: prior activity prevents another proactive opening that day. Schedule a few minutes ahead in a named zone. Close the app. Check the tutor receives one actual question, not just a prompt, then leave it unanswered through another check-in. Answer, ask for a hint and check the recorded level and review date. Pause delivery and confirm silence. Restart only the disposable server and try a replacement tutor. Verify prior focus and a due review, then repeat with Spanish. Inspect a draft generated from a new goal before enrolling. Leave delivery disabled and remove the test source when done.

## Contributing

Keep naming local to the domain: concrete nouns for data, verbs for transitions, explicit time units where durations meet instants. Prefer small typed modules over generic managers. Preserve the Roam API's spelling and idiomatic TypeScript. Use conventional commits. Run the checks and both test suites before sharing a change.
