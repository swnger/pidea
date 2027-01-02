import { Button, Field, TextArea } from "@earendil-works/elanor-react";
import { useState } from "react";
import { bundled, requestLimit } from "../engine/courses.ts";
import type { Course, CourseDraft } from "../engine/types.ts";
import styles from "./pidea.module.css";
import { type Props, Target, tutorFor } from "./shared.tsx";

type CoursePage = Props & { back: () => void };

function CourseEntry({
	title,
	goal,
	openBuilder,
	disabled = false,
	preview,
	waiting = false,
}: {
	title: string;
	goal: string;
	openBuilder?: () => void;
	disabled?: boolean;
	preview: () => void;
	waiting?: boolean;
}) {
	return (
		<div className={styles.row}>
			<div>
				<strong>{title}</strong>
				{openBuilder && <span className={styles.draftLabel}>Draft</span>}
				<p>{goal}</p>
			</div>
			<div className={styles.rowActions}>
				{openBuilder && <Button onClick={openBuilder}>Open builder</Button>}
				<Button hierarchy={openBuilder ? "tertiary" : "secondary"} disabled={disabled} onClick={preview}>
					{disabled ? "Enrolled" : waiting ? "View" : "Preview"}
				</Button>
			</div>
		</div>
	);
}

export function DraftList({
	drafts,
	preview,
	dispatch,
}: {
	dispatch: Props["dispatch"];
	drafts: CourseDraft[];
	preview: (id: string) => void;
}) {
	if (!drafts.length) return null;
	return (
		<section>
			<h2>Drafts</h2>
			{drafts.map(({ id, course, goal }) => (
				<CourseEntry
					key={id}
					openBuilder={() => dispatch({ kind: "openBuilder", draftId: id })}
					title={course?.title ?? (goal.length > 100 ? `${goal.slice(0, 100)}…` : goal)}
					goal={course?.goals[0] ?? "Awaiting a proposal in Course Builder"}
					waiting={!course}
					preview={() => preview(id)}
				/>
			))}
		</section>
	);
}

function DraftActions({ draft, dispatch, back }: Pick<Props, "dispatch"> & { draft: CourseDraft; back: () => void }) {
	const [discarding, setDiscarding] = useState(false);
	const [refining, setRefining] = useState(false);
	const [request, edit] = useState("");
	if (discarding)
		return (
			<section>
				<strong>{draft.editingCourseId ? "Discard these changes?" : "Discard this draft?"}</strong>
				<p>
					{draft.editingCourseId
						? "Your course and progress will stay the same."
						: "This removes only this draft from your library."}
					{draft.builder && " Its builder conversation will be archived."}
				</p>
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
					<TextArea
						className={styles.goal}
						rows={3}
						value={request}
						onValueChange={edit}
						maxLength={requestLimit}
					/>
				</Field.Root>
			)}
			<div className={styles.actions}>
				{refining ? (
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
						{!draft.editingCourseId &&
							(draft.course ? (
								<Button onClick={() => setRefining(true)}>Refine in Course Builder</Button>
							) : (
								<Button onClick={() => dispatch({ kind: "draft", draftId: draft.id, goal: draft.goal })}>
									Retry request
								</Button>
							))}
						<Button onClick={() => dispatch({ kind: "openBuilder", draftId: draft.id })}>
							{draft.editingCourseId ? "Open builder" : "Open Course Builder"}
						</Button>
					</>
				)}
				<Button hierarchy="tertiary" onClick={() => setDiscarding(true)}>
					{draft.editingCourseId ? "Discard changes" : "Discard draft"}
				</Button>
			</div>
		</section>
	);
}

function ChangeSummary({
	current,
	proposed,
	blocked,
	apply,
}: {
	current: Course;
	proposed: Course;
	blocked: boolean;
	apply: () => void;
}) {
	const before = new Set(current.skills.map((skill) => skill.id));
	const after = new Set(proposed.skills.map((skill) => skill.id));
	return (
		<section>
			<h2>Changes to {current.title}</h2>
			<strong>
				Skills: {[...after].filter((id) => !before.has(id)).length} added ·{" "}
				{[...before].filter((id) => !after.has(id)).length} removed
			</strong>
			<p>
				Progress and reviews carry over for skills and concepts with the same IDs. New IDs start fresh. Removed IDs
				lose their progress.
			</p>
			<p>Applying changes keeps your tutor and archives the builder chat.</p>
			{blocked && <p>Finish or skip the current question in Today before applying changes.</p>}
			<Button hierarchy="primary" disabled={blocked} onClick={apply}>
				Apply changes
			</Button>
		</section>
	);
}

export function NewCourse(props: CoursePage & { today: () => void; draftId?: string }) {
	const { state, dispatch, back, today, draftId } = props;

	const [choice, choose] = useState<Course | null>(null);
	const [enrolling, setEnrolling] = useState<Course | null>(null);
	const [goal, editGoal] = useState("");
	const [target, setTarget] = useState(4);
	const draft = state.drafts.find((item) => item.id === draftId);
	const editing = draft?.editingCourseId;
	const current = state.courses.find((item) => item.course.id === editing)?.course;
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
				← {editing ? "Course details" : choice ? "New course" : "Courses"}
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
						{editing ? "Unpublished changes" : draft ? "Draft" : "Course preview"} · {course.skills.length} skills
					</div>
					<h1>{course.title}</h1>
					{course.goals.map((goal) => (
						<p key={goal}>{goal}</p>
					))}
					{editing && current && draft && (
						<ChangeSummary
							current={current}
							proposed={course}
							blocked={state.pending?.course === editing}
							apply={() => {
								dispatch({ kind: "applyChanges", draftId: draft.id });
								back();
							}}
						/>
					)}
					<section>
						{editing ? (
							<h2>Proposed skill map</h2>
						) : (
							<>
								<h2>Where you’ll start</h2>
								<p>
									{course.skills[0]?.branch ?? course.skills[0]?.title} · A short placement will help us choose
									your first focus.
								</p>
							</>
						)}
						{course.skills.map((skill) => (
							<div key={skill.id}>
								<strong>{skill.title}</strong>
								{skill.concepts.map((concept) => (
									<p key={concept.id}>{concept.objective}</p>
								))}
							</div>
						))}
					</section>
					{!editing && (
						<>
							{draft && (
								<p>
									Enrolling creates a new private tutor.
									{draft.builder && " This draft’s builder will be archived."}
								</p>
							)}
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
					)}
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
							Each draft gets a private Course Builder that can research files, websites and GitHub with your
							usual Roam tools. Include paths or links, then review the draft before enrolling.
						</p>
						<Field.Root>
							<Field.Label>What would you like to learn?</Field.Label>
							<TextArea
								className={styles.goal}
								placeholder="I’d like to understand how inflation affects everyday decisions."
								value={goal}
								onValueChange={editGoal}
								rows={4}
								maxLength={requestLimit}
							/>
						</Field.Root>
						<Button
							hierarchy="primary"
							disabled={!goal.trim()}
							onClick={() => dispatch({ kind: "draft", goal: goal.trim() })}
						>
							Draft course
						</Button>
					</section>
				</>
			)}
			{draft && <DraftActions dispatch={dispatch} draft={draft} back={back} />}
		</>
	);
}
