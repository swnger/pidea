import { Button, Field, TextArea } from "@earendil-works/elanor-react";
import { useState } from "react";
import { bundled } from "../engine/courses.ts";
import type { Course, CourseDraft } from "../engine/types.ts";
import styles from "./pidea.module.css";
import { type Props, Target, tutorFor } from "./shared.tsx";

type CoursePage = Props & { back: () => void };

function CourseEntry({
	title,
	goal,
	draft = false,
	disabled = false,
	preview,
	waiting = false,
}: {
	title: string;
	goal: string;
	draft?: boolean;
	disabled?: boolean;
	preview: () => void;
	waiting?: boolean;
}) {
	return (
		<div className={styles.row}>
			<div>
				<strong>{title}</strong>
				{draft && <span className={styles.draftLabel}>Draft</span>}
				<p>{goal}</p>
			</div>
			<Button disabled={disabled} onClick={preview}>
				{disabled ? "Enrolled" : waiting ? "View" : "Preview"}
			</Button>
		</div>
	);
}

export function DraftList({ drafts, preview }: { drafts: CourseDraft[]; preview: (id: string) => void }) {
	if (!drafts.length) return null;
	return (
		<section>
			<h2>Drafts</h2>
			{drafts.map(({ id, course, goal }) => (
				<CourseEntry
					key={id}
					draft
					title={course?.title ?? (goal.length > 100 ? `${goal.slice(0, 100)}…` : goal)}
					goal={course?.goals[0] ?? "Awaiting a proposal in Course Builder"}
					waiting={!course}
					preview={() => preview(id)}
				/>
			))}
		</section>
	);
}

function DraftActions({
	draft,
	dispatch,
	back,
	open,
	bound,
	bind,
}: Pick<Props, "dispatch" | "open" | "bound" | "bind"> & { draft: CourseDraft; back: () => void }) {
	const [discarding, setDiscarding] = useState(false);
	const [refining, setRefining] = useState(false);
	const [request, edit] = useState("");
	if (discarding)
		return (
			<section>
				<strong>Discard this draft?</strong>
				<p>This removes only this draft from your library. The builder conversation stays in Roam.</p>
				<div className={styles.actions}>
					<Button onClick={() => setDiscarding(false)}>Cancel</Button>
					<Button
						hierarchy="secondary"
						onClick={() => {
							dispatch({ kind: "discard", draftId: draft.id });
							back();
						}}
					>
						Confirm discard
					</Button>
				</div>
			</section>
		);
	return (
		<section>
			{refining && (
				<Field.Root>
					<Field.Label>What should change?</Field.Label>
					<TextArea className={styles.goal} rows={3} value={request} onValueChange={edit} maxLength={2000} />
				</Field.Root>
			)}
			<div className={styles.actions}>
				{!bound ? (
					<Button onClick={bind}>Connect Course Builder</Button>
				) : refining ? (
					<>
						<Button
							disabled={!request.trim()}
							onClick={() => dispatch({ kind: "draft", draftId: draft.id, goal: request.trim() })}
						>
							Send changes
						</Button>
						<Button onClick={() => setRefining(false)}>Cancel</Button>
					</>
				) : (
					<>
						{draft.course ? (
							<Button onClick={() => setRefining(true)}>Refine in Course Builder</Button>
						) : (
							<Button onClick={() => dispatch({ kind: "draft", draftId: draft.id, goal: draft.goal })}>
								Retry request
							</Button>
						)}
						<Button onClick={open}>Open Course Builder</Button>
					</>
				)}
				<Button hierarchy="tertiary" onClick={() => setDiscarding(true)}>
					Discard draft
				</Button>
			</div>
		</section>
	);
}

export function NewCourse(props: CoursePage & { today: () => void; draftId?: string }) {
	const { state, dispatch, back, today, draftId } = props;
	const builder = tutorFor(props, "");
	const { bound, bind, open } = builder;
	const [choice, choose] = useState<Course | null>(null);
	const [enrolling, setEnrolling] = useState<Course | null>(null);
	const [goal, editGoal] = useState("");
	const [target, setTarget] = useState(4);
	const draft = state.drafts.find((item) => item.id === draftId);
	const enrolled = (course: Course) => state.courses.some((item) => item.course.id === course.id);
	const course = choice ?? draft?.course;
	return (
		<>
			<Button
				hierarchy="tertiary"
				onClick={
					choice
						? () => {
								choose(null);
								setEnrolling(null);
							}
						: back
				}
			>
				← {choice ? "New course" : "Courses"}
			</Button>
			{enrolling && enrolled(enrolling) ? (
				<>
					<h1>{enrolling.title}</h1>
					<p>This course is in your library. Start from Today whenever you’re ready.</p>
					<div className={styles.actions}>
						{!tutorFor(props, enrolling.id).bound && (
							<Button hierarchy="primary" onClick={tutorFor(props, enrolling.id).bind}>
								Create private tutor
							</Button>
						)}
						<Button onClick={today}>Go to Today</Button>
					</div>
				</>
			) : draftId && !draft ? (
				<p>This draft is no longer available.</p>
			) : course ? (
				<>
					<div className={styles.eyebrow}>
						{draft ? "Draft" : "Course preview"} · {course.skills.length} skills
					</div>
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
								setEnrolling(course);
								dispatch(
									draft
										? { kind: "enrollDraft", draftId: draft.id, target }
										: { kind: "enroll", course, target },
								);
							}}
						>
							Enroll in course
						</Button>
					</div>
				</>
			) : draft ? (
				<>
					<h1>Draft in progress</h1>
					<p>{draft.goal}</p>
					<p>Check the Course Builder for questions before retrying.</p>
				</>
			) : (
				<>
					<h1>What would you like to learn?</h1>
					<section>
						<h2>Start with a course</h2>
						{bundled.map((course) => (
							<CourseEntry
								key={course.id}
								title={course.title}
								goal={course.goals[0]}
								disabled={enrolled(course)}
								preview={() => choose(course)}
							/>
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
			)}
			{draft && <DraftActions {...builder} dispatch={dispatch} draft={draft} back={back} />}
		</>
	);
}
