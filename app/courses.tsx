import { Button, Field, TextArea } from "@earendil-works/elanor-react";
import { useState } from "react";
import { bundled } from "../engine/courses.ts";
import { plan } from "../engine/plan.ts";
import type { Course, Enrollment } from "../engine/types.ts";
import styles from "./pidea.module.css";
import { Entry, localTime, type Props, Target, tutorFor } from "./shared.tsx";

type CoursePage = Props & { back: () => void };

export function NewCourse(props: CoursePage & { today: () => void }) {
	const { state, dispatch, back, today } = props;
	const { bound, bind, open } = tutorFor(props, "");
	const [choice, choose] = useState<Course | null>(null);
	const [goal, editGoal] = useState("");
	const [target, setTarget] = useState(4);
	const course = choice ?? state.draft;
	const enrolled = (course: Course) => state.courses.some((item) => item.course.id === course.id);
	return (
		<>
			<Button hierarchy="tertiary" onClick={choice ? () => choose(null) : back}>
				← {choice ? "New course" : "Courses"}
			</Button>
			{!course ? (
				<>
					<h1>What would you like to learn?</h1>
					<section>
						<h2>Start with a course</h2>
						{bundled.map((course) => (
							<div key={course.id} className={styles.row}>
								<div>
									<strong>{course.title}</strong>
									<p>{course.goals[0]}</p>
								</div>
								<Button disabled={enrolled(course)} onClick={() => choose(course)}>
									{enrolled(course) ? "Enrolled" : "Preview"}
								</Button>
							</div>
						))}
					</section>
					<section>
						<h2>Build your own</h2>
						<p>
							The Course Builder can research files, websites and GitHub with your usual Roam tools. Include
							paths or links, then review the draft before enrolling.
						</p>
						<Field.Root>
							<Field.Label>What would you like to learn?</Field.Label>
							<TextArea
								className={styles.goal}
								placeholder="I’d like to understand how inflation affects everyday decisions."
								value={goal}
								onValueChange={editGoal}
								rows={4}
								maxLength={2000}
							/>
						</Field.Root>
						{bound ? (
							<div className={styles.actions}>
								<Button
									hierarchy="primary"
									disabled={!goal.trim()}
									onClick={() => dispatch({ kind: "draft", goal: goal.trim() })}
								>
									Draft course
								</Button>
								<Button hierarchy="tertiary" onClick={open}>
									Open Course Builder
								</Button>
							</div>
						) : (
							<Button onClick={bind}>Create private tutor</Button>
						)}
					</section>
				</>
			) : enrolled(course) ? (
				<>
					<h1>{course.title}</h1>
					<p>This course is in your library. Start from Today whenever you’re ready.</p>
					<div className={styles.actions}>
						{!tutorFor(props, course.id).bound && (
							<Button hierarchy="primary" onClick={tutorFor(props, course.id).bind}>
								Create private tutor
							</Button>
						)}
						<Button onClick={today}>Go to Today</Button>
					</div>
				</>
			) : (
				<>
					<div className={styles.eyebrow}>Course preview · {course.skills.length} skills</div>
					<h1>{course.title}</h1>
					{course.goals.map((goal) => (
						<p key={goal}>{goal}</p>
					))}
					<section>
						<h2>Where you’ll start</h2>
						<p>
							{course.skills[0]?.branch ?? course.skills[0]?.title} · A short placement will help us choose your
							first focus.
						</p>
						{course.skills.map((skill) => (
							<div key={skill.id}>
								<strong>{skill.title}</strong>
								{skill.concepts.map((concept) => (
									<p key={concept.id}>{concept.objective}</p>
								))}
							</div>
						))}
					</section>
					<Target value={target} change={setTarget} />
					<div className={styles.actions}>
						<Button
							hierarchy="primary"
							onClick={() => {
								choose(course);
								dispatch({ kind: "enroll", course, target });
							}}
						>
							Enroll in course
						</Button>
						{!choice && bound && <Button onClick={open}>Refine in Course Builder</Button>}
						{!choice && (
							<Button hierarchy="tertiary" onClick={() => dispatch({ kind: "discard" })}>
								Discard draft
							</Button>
						)}
					</div>
				</>
			)}
		</>
	);
}

const levels = [
	"Unaware",
	"Recognizes",
	"Follows an explanation",
	"Applies with help",
	"Applies independently",
	"Teaches and handles edge cases",
];

function CoursePreferences({ enrollment, dispatch }: { enrollment: Enrollment; dispatch: Props["dispatch"] }) {
	const [minutes, setMinutes] = useState(String(enrollment.minutes));
	const [target, setTarget] = useState(enrollment.target);
	const valid = /^\d+$/.test(minutes) && Number(minutes) <= 120;
	return (
		<section>
			<h2>Course preferences</h2>
			<Entry numeric label="Daily allocation in minutes (0 for automatic)" value={minutes} onChange={setMinutes} />
			<p>
				{valid ? "Allocations are balanced within your total daily budget." : "Enter a whole number from 0 to 120."}
			</p>
			<Target value={target} change={setTarget} />
			<Button
				disabled={!valid || (target === enrollment.target && Number(minutes) === enrollment.minutes)}
				onClick={() =>
					dispatch({
						kind: "course",
						course: enrollment.course.id,
						minutes: Number(minutes),
						target,
						paused: enrollment.paused,
						focus: enrollment.focus,
					})
				}
			>
				Save preferences
			</Button>
		</section>
	);
}

export function CourseDetail(props: CoursePage & { enrollment: Enrollment }) {
	const { enrollment, back, state, dispatch } = props;
	const { bound, bind, open } = tutorFor(props, enrollment.course.id);
	const { course, paused, target, minutes, placement, skills, reviews, focus } = enrollment;
	const hasTime = !paused && plan(state, Date.now(), { course: course.id }).length > 0;
	const selected = course.skills.find((skill) => skill.id === focus);
	const branches = Map.groupBy(course.skills, (skill) => skill.branch ?? "");
	const recent = course.skills.filter((skill) => skills[skill.id]).sort((a, b) => skills[b.id].at - skills[a.id].at);
	const upcoming = course.skills
		.flatMap((skill) =>
			skill.concepts
				.filter((concept) => reviews[concept.id])
				.map((concept) => ({ concept, due: reviews[concept.id].due })),
		)
		.sort((a, b) => a.due - b.due);
	const change = (changes: { paused?: boolean; focus?: string }) =>
		dispatch({ kind: "course", course: course.id, target, minutes, focus, paused, ...changes });
	return (
		<>
			<Button hierarchy="tertiary" onClick={back}>
				← Courses
			</Button>
			<div className={styles.lead}>
				<div className={styles.eyebrow}>
					{paused ? "Paused" : placement >= 0 ? `Placement · ${placement} answered` : `Goal · Level ${target}`}
				</div>
				<h1>{course.title}</h1>
				<p>{selected ? `Current focus: ${selected.title}` : course.goals[0]}</p>
				<div className={styles.actions}>
					{!bound ? (
						<Button hierarchy="primary" onClick={bind}>
							Create private tutor
						</Button>
					) : state.pending?.course === course.id ? (
						<Button hierarchy="primary" onClick={open}>
							Open current lesson
						</Button>
					) : (
						<>
							{!paused &&
								(state.pending ? (
									<p>Finish the current lesson in Today before starting another.</p>
								) : !hasTime ? (
									<p>No more practice planned for this course today.</p>
								) : (
									<Button hierarchy="primary" onClick={() => dispatch({ kind: "start", course: course.id })}>
										{placement >= 0 ? "Continue placement" : "Continue learning"}
									</Button>
								))}
							<Button onClick={open}>Open course tutor</Button>
						</>
					)}
					<Button hierarchy={paused ? "primary" : "tertiary"} onClick={() => change({ paused: !paused })}>
						{paused ? "Resume course" : "Pause course"}
					</Button>
				</div>
			</div>
			<section>
				<h2>Skill map</h2>
				<p>
					Goal: {target} · {levels[target]}. Choose a focus to guide your next lesson.
				</p>
				{[...branches].map(([branch, group]) => (
					<div key={branch}>
						{branch && <h3>{branch}</h3>}
						{group.map((skill) => {
							const level = skills[skill.id]?.level;
							return (
								<div key={skill.id} className={styles.row}>
									<div>
										<strong>{skill.title}</strong>
										<p>{level == null ? "Not assessed" : `${level}/5 · ${levels[level]}`}</p>
									</div>
									{focus === skill.id ? (
										<Button
											aria-label="Clear current focus"
											hierarchy="secondary"
											onClick={() => change({ focus: "" })}
										>
											Current focus ×
										</Button>
									) : (
										<Button
											hierarchy="tertiary"
											aria-label={`Focus on ${skill.title}`}
											onClick={() => change({ focus: skill.id })}
										>
											Focus
										</Button>
									)}
								</div>
							);
						})}
					</div>
				))}
			</section>
			{recent.some((skill) => skills[skill.id].misconception) && (
				<section>
					<h2>Worth revisiting</h2>
					{recent
						.filter((skill) => skills[skill.id].misconception)
						.map((skill) => (
							<div key={skill.id} className={styles.row}>
								<div>
									<strong>{skill.title}</strong>
									<p>{skills[skill.id].misconception}</p>
								</div>
								{hasTime && bound && !state.pending && (
									<Button onClick={() => dispatch({ kind: "start", course: course.id, skill: skill.id })}>
										Practice
									</Button>
								)}
							</div>
						))}
				</section>
			)}
			<section>
				<h2>Upcoming reviews</h2>
				{!upcoming.length && <p>Your first recall practice will set a review date.</p>}
				{upcoming.slice(0, 5).map(({ concept, due }) => (
					<div className={styles.row} key={concept.id}>
						<div>{concept.objective}</div>
						<span>{localTime(due, state.settings.timeZone)}</span>
					</div>
				))}
			</section>
			{recent.length > 0 && (
				<section>
					<h2>Recent feedback</h2>
					{recent.slice(0, 3).map((skill) => (
						<div key={skill.id}>
							<strong>{skill.title}</strong>
							<p>{skills[skill.id].assessment}</p>
						</div>
					))}
				</section>
			)}
			<CoursePreferences key={`${minutes}:${target}`} enrollment={enrollment} dispatch={dispatch} />
			{props.resetCourse && (
				<section>
					<h2>Manage course</h2>
					<CourseManagement course={course} reset={props.resetCourse} />
				</section>
			)}
		</>
	);
}

export function CourseManagement({
	course,
	reset,
	replace,
}: {
	course: Course;
	reset?: Props["resetCourse"];
	replace?: () => void;
}) {
	const [kind, confirm] = useState<"restart" | "delete" | "replace" | null>(null);
	if (!kind)
		return (
			<div className={styles.management}>
				{replace && (
					<Button hierarchy="secondary" onClick={() => confirm("replace")}>
						Replace tutor…
					</Button>
				)}
				{reset && (
					<>
						<Button hierarchy="secondary" onClick={() => confirm("restart")}>
							Restart course…
						</Button>
						<Button hierarchy="secondary" onClick={() => confirm("delete")}>
							Delete course…
						</Button>
					</>
				)}
			</div>
		);
	const title = { replace: "Replace tutor for", restart: "Restart", delete: "Delete" }[kind];
	return (
		<div className={styles.confirmation}>
			<strong>
				{title} {course.title}?
			</strong>
			{kind === "replace" ? (
				<p>
					You’ll get a fresh conversation and keep your progress. Scheduled lessons will pause until you enable
					them again.
				</p>
			) : (
				<p>
					This archives the previous tutor conversation and permanently clears this course’s attempts and progress.{" "}
					{kind === "restart"
						? "You’ll get a new tutor and keep your learning goal, allocation and pause setting."
						: "This removes the course from your library. Deleting the last course tutor turns off scheduled lessons."}{" "}
					Time spent today still counts.
				</p>
			)}
			<div className={styles.actions}>
				<Button hierarchy="secondary" onClick={() => confirm(null)}>
					Cancel
				</Button>
				<Button
					onClick={() => {
						confirm(null);
						if (kind === "replace") replace?.();
						else reset?.(course.id, kind);
					}}
				>
					{kind === "replace" ? "Create replacement" : `Confirm ${kind}`}
				</Button>
			</div>
		</div>
	);
}
