import { Button } from "@earendil-works/elanor-react";
import { CheckIcon } from "@earendil-works/pi-roam/v1/web";
import { useId, useState } from "react";
import { nextRun, validateSettings } from "../engine/plan.ts";
import type { Enrollment, Settings } from "../engine/types.ts";
import { CourseReset } from "./courses.tsx";
import styles from "./pidea.module.css";
import { Delivery, Entry, localTime, type Props, tutorFor } from "./shared.tsx";

const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function preview(settings: Settings) {
	if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(settings.time) || !settings.days.length || !settings.timeZone) return null;
	try {
		// Older browsers lack Temporal. The server still computes the exact next run when saved.
		if (typeof Temporal === "undefined") {
			const { days, time } = validateSettings(settings);
			return `${days.map((day) => weekdays[day - 1]).join(", ")} at ${time}`;
		}
		return localTime(nextRun(settings, Date.now()), settings.timeZone);
	} catch {
		return null;
	}
}

function Allocation({ item, dispatch }: { item: Enrollment; dispatch: Props["dispatch"] }) {
	const { course, minutes, paused, target, focus } = item;
	const [value, setValue] = useState(String(minutes));
	return (
		<div className={styles.allocation}>
			<Entry numeric label={course.title} value={value} onChange={setValue} />
			<Button
				disabled={!/^\d+$/.test(value) || Number(value) > 120 || Number(value) === minutes}
				onClick={() =>
					dispatch({ kind: "course", course: course.id, minutes: Number(value), paused, target, focus })
				}
			>
				Apply
			</Button>
		</div>
	);
}

function Tutor(props: Props & { item: Enrollment }) {
	const { course, paused } = props.item;
	const { bound, bind, open } = tutorFor(props, course.id);
	const [replace, setReplace] = useState(false);
	return (
		<fieldset className={styles.group} aria-label={course.title}>
			<h3>
				{course.title}
				{paused ? " · Paused" : ""}
			</h3>
			{!bound ? (
				<Button onClick={bind}>Create private tutor</Button>
			) : replace ? (
				<>
					<p>
						Move future lessons to a new private conversation? Your progress stays here. Your old tutor will no
						longer receive lessons. Scheduled delivery will pause until you enable it again.
					</p>
					<div className={styles.actions}>
						<Button
							onClick={() => {
								setReplace(false);
								bind();
							}}
						>
							Create replacement
						</Button>
						<Button hierarchy="tertiary" onClick={() => setReplace(false)}>
							Cancel
						</Button>
					</div>
				</>
			) : (
				<div className={styles.actions}>
					<Button onClick={open}>Open course tutor</Button>
					<Button hierarchy="tertiary" onClick={() => setReplace(true)}>
						Replace tutor…
					</Button>
				</div>
			)}
			{props.resetCourse && <CourseReset course={course} reset={props.resetCourse} />}
		</fieldset>
	);
}

export function Preferences(props: Props) {
	const {
		state: { courses, settings },
		dispatch,
	} = props;
	const zoneList = useId();
	const [minutes, setMinutes] = useState(String(settings.minutes));
	const [retention, setRetention] = useState(String(Math.round(settings.retention * 100)));
	const [time, setTime] = useState(settings.time);
	const [zone, setZone] = useState(settings.timeZone);
	const [days, setDays] = useState(settings.days);
	const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
	const draft = {
		minutes: Number(minutes),
		retention: Number(retention) / 100,
		time: time.trim(),
		timeZone: zone.trim(),
		days,
		enabled: settings.enabled,
	};
	const candidate = preview(draft);
	const valid =
		/^\d+$/.test(minutes) &&
		draft.minutes >= 1 &&
		draft.minutes <= 120 &&
		/^[7-9]\d$/.test(retention) &&
		candidate !== null;
	const save = (enabled: boolean) => dispatch({ kind: "settings", settings: { ...draft, enabled } });
	const active = courses.filter((item) => !item.paused);
	const ready = active.length > 0 && active.every(({ course }) => tutorFor(props, course.id).bound);
	return (
		<>
			<h1>Settings</h1>
			<section>
				<h2>Delivery</h2>
				<div className={styles.row}>
					<Delivery {...props} />
					{settings.enabled && (
						<Button onClick={() => dispatch({ kind: "settings", settings: { ...settings, enabled: false } })}>
							Pause delivery
						</Button>
					)}
				</div>
				<div className={styles.fields}>
					<Entry label="Total minutes per day · 1–120" numeric value={minutes} onChange={setMinutes} />
					<Entry label="Desired recall (%) · 70–99" numeric value={retention} onChange={setRetention} />
				</div>
				<div className={styles.fields}>
					<Entry label="Local time · HH:MM" value={time} onChange={setTime} />
					<Entry label="Time zone" value={zone} onChange={setZone} list={zoneList} />
				</div>
				<datalist id={zoneList}>
					{["UTC", ...Intl.supportedValuesOf("timeZone")].map((name) => (
						<option key={name} value={name} />
					))}
				</datalist>
				{zone !== browserZone && (
					<Button hierarchy="tertiary" onClick={() => setZone(browserZone)}>
						Use {browserZone}
					</Button>
				)}
				<fieldset className={styles.studyDays}>
					<legend>Study days</legend>
					<div className={styles.week}>
						{weekdays.map((name, index) => {
							const day = index + 1;
							const selected = days.includes(day);
							return (
								<Button
									key={name}
									aria-pressed={selected}
									hierarchy={selected ? "primary" : "secondary"}
									onClick={() =>
										setDays(selected ? days.filter((id) => id !== day) : [...days, day].sort((a, b) => a - b))
									}
								>
									<span className={styles.day}>
										<span aria-hidden="true">{selected ? <CheckIcon /> : "–"}</span>
										{name}
									</span>
								</Button>
							);
						})}
					</div>
				</fieldset>
				<div aria-live="polite">
					{!valid
						? "Check the ranges, time and time zone, and choose at least one study day."
						: `Next available time: ${candidate} · ${draft.timeZone}`}
				</div>
				<p>
					Scheduled lessons let your Roam model ask a question in a course’s private conversation without a message
					from you. Roam must be running. Your model provider may charge for each lesson. We’ll wait if you already
					have a question.
				</p>
				{!settings.enabled && !active.length && <p>Enroll in or resume a course to enable delivery.</p>}
				<div className={styles.actions}>
					<Button
						hierarchy={settings.enabled ? "primary" : "secondary"}
						disabled={!valid}
						onClick={() => save(settings.enabled)}
					>
						{settings.enabled ? "Save schedule" : "Save with delivery off"}
					</Button>
					{!settings.enabled && ready && (
						<Button hierarchy="primary" disabled={!valid} onClick={() => save(true)}>
							Enable scheduled lessons
						</Button>
					)}
				</div>
			</section>
			{courses.length > 0 && (
				<section>
					<h2>Course tutors</h2>
					{courses.map((item) => (
						<Tutor key={item.course.id} {...props} item={item} />
					))}
				</section>
			)}
			{active.length > 0 && (
				<section>
					<h2>Course allocations</h2>
					<p>
						Enter minutes from 1 to 120, or 0 for automatic. We balance these shares within your total daily
						budget.
					</p>
					{active.map((item) => (
						<Allocation key={`${item.course.id}:${item.minutes}`} item={item} dispatch={dispatch} />
					))}
				</section>
			)}
		</>
	);
}
