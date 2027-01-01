import { Button } from "@earendil-works/elanor-react";
import { ChatBubbleIcon, ErrorLine } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import { plan, today } from "../engine/plan.ts";
import type { Enrollment } from "../engine/types.ts";
import { CourseDetail } from "./courses.tsx";
import { DraftList, NewCourse } from "./new-course.tsx";
import styles from "./pidea.module.css";
import { Preferences } from "./settings.tsx";
import { Delivery, type Props, tutorFor } from "./shared.tsx";

const tabs = ["Today", "Courses", "Settings"] as const;
type Page = (typeof tabs)[number] | "New course" | { id: string } | { draftId: string };
type Navigate = (page: Page) => void;

export function Pidea(props: Props) {
	const { state, error, pending } = props;
	const [page, navigate] = useState<Page>("Today");
	const tab = page === "Today" || page === "Settings" ? page : "Courses";
	const draftId = typeof page === "object" && "draftId" in page ? page.draftId : undefined;
	const editing = state.drafts.find((draft) => draft.id === draftId)?.editingCourseId;
	const selected =
		typeof page === "object" && "id" in page ? state.courses.find(({ course }) => course.id === page.id) : undefined;
	return (
		<div
			className={styles.root}
			key={typeof page === "string" ? page : "draftId" in page ? `draft:${page.draftId}` : `course:${page.id}`}
		>
			<div className={styles.sheet}>
				<header className={styles.row}>
					<div className={styles.brand}>
						<svg
							width="30"
							height="30"
							aria-hidden="true"
							viewBox="0 0 32 32"
							fill="none"
							stroke="currentColor"
							strokeWidth="2.3"
							strokeLinecap="round"
						>
							<path d="M3 9Q9 6 16 9Q23 6 29 9M11 8Q11 20 7 24M21 8V21Q21 27 26 23" />
						</svg>
						Pidea
					</div>
					<nav className={styles.tabs} aria-label="Pidea">
						{tabs.map((name) => (
							<Button
								key={name}
								hierarchy={tab === name ? "secondary" : "tertiary"}
								aria-current={tab === name ? "page" : undefined}
								onClick={() => navigate(name)}
							>
								{name}
							</Button>
						))}
					</nav>
					<ChatPicker {...props} />
				</header>
				<div className={styles.notice} aria-live="polite">
					{pending && "Saving…"}
					{error && <ErrorLine text={error} />}
				</div>
				<div inert={pending} className={styles.body}>
					{page === "Today" ? (
						<Today {...props} navigate={navigate} />
					) : page === "Settings" ? (
						<Preferences {...props} key={JSON.stringify(state.settings)} />
					) : page === "New course" || draftId ? (
						<NewCourse
							draftId={draftId}
							{...props}
							today={() => navigate("Today")}
							back={() => navigate(editing ? { id: editing } : "Courses")}
						/>
					) : selected ? (
						<CourseDetail
							{...props}
							enrollment={selected}
							preview={(draftId) => navigate({ draftId })}
							back={() => navigate("Courses")}
						/>
					) : (
						<Library {...props} navigate={navigate} />
					)}
				</div>
			</div>
		</div>
	);
}

function ChatPicker(props: Props) {
	const { courses, drafts } = props.state;
	const [expanded, setExpanded] = useState(false);
	const tutors = courses.flatMap(({ course, paused }) => {
		const tutor = tutorFor(props, course.id);
		return tutor.bound
			? [{ id: course.id, title: course.title + (paused ? " · Paused" : ""), open: tutor.open }]
			: [];
	});
	const builders = drafts
		.filter((d) => d.builder)
		.map(({ id, course, goal, editingCourseId }) => ({
			id,
			title: editingCourseId
				? `${courses.find((item) => item.course.id === editingCourseId)?.course.title ?? course?.title} · Editing`
				: (course?.title ?? goal.slice(0, 100)),
			open: () => props.dispatch({ kind: "openBuilder", draftId: id }),
		}));
	const chats = [...tutors, ...builders];
	if (!chats.length) return null;
	const single = chats.length === 1 ? chats[0] : null;
	return (
		<>
			<Button
				hierarchy="secondary"
				disabled={props.pending}
				aria-expanded={single ? undefined : expanded}
				onClick={single ? single.open : () => setExpanded(!expanded)}
			>
				<ChatBubbleIcon aria-hidden="true" /> Chats
			</Button>
			{!single && expanded && (
				<div className={styles.picker}>
					{Object.entries({ Tutors: tutors, Builders: builders }).map(
						([label, items]) =>
							items.length > 0 && (
								<fieldset key={label} className={styles.group}>
									<legend>{label}</legend>
									{items.map(({ id, title, open }) => (
										<div className={styles.row} key={id}>
											<strong>{title}</strong>
											<Button
												disabled={props.pending}
												aria-label={`Open ${label === "Tutors" ? "tutor" : "builder"} · ${title}`}
												onClick={() => {
													setExpanded(false);
													open();
												}}
											>
												Open
											</Button>
										</div>
									))}
								</fieldset>
							),
					)}
				</div>
			)}
		</>
	);
}

function CourseList(props: Props & { courses: Enrollment[]; navigate: Navigate; today?: boolean }) {
	const { courses, navigate, today } = props;
	return courses.map(({ course, placement, target, skills, minutes }) => {
		const tutor = tutorFor(props, course.id);
		const editing = props.state.drafts.some((d) => d.editingCourseId === course.id);
		const atGoal = course.skills.filter(({ id }) => (skills[id]?.level ?? -1) >= target).length;
		return (
			<div key={course.id} className={styles.row}>
				<div>
					<strong>{course.title}</strong>
					{editing && <span className={styles.draftLabel}>Unpublished changes</span>}
					<p>
						{placement >= 0 ? "Placement in progress" : `${atGoal} of ${course.skills.length} skills at goal`} ·{" "}
						{minutes ? `${minutes} min` : "Auto allocation"}
					</p>
				</div>
				<div className={styles.rowActions}>
					{tutor.bound && <Button onClick={tutor.open}>Open tutor</Button>}
					<Button
						hierarchy="tertiary"
						aria-label={today ? `View ${course.title}` : `Details · ${course.title}`}
						onClick={() => navigate({ id: course.id })}
					>
						{today ? "View →" : "Details"}
					</Button>
				</div>
			</div>
		);
	});
}

function Library(props: Props & { navigate: Navigate }) {
	const { state, navigate } = props;
	return (
		<>
			<div className={styles.row}>
				<h1>Courses</h1>
				<Button hierarchy="primary" onClick={() => navigate("New course")}>
					New course
				</Button>
			</div>
			{!state.courses.length && !state.drafts.length && (
				<p>Pick a subject you’re curious about, or ask your tutor to shape a course around your goal.</p>
			)}
			<DraftList
				dispatch={props.dispatch}
				drafts={state.drafts.filter((d) => !d.editingCourseId)}
				preview={(draftId) => navigate({ draftId })}
			/>
			{[false, true].map((paused) => {
				const courses = state.courses.filter((course) => course.paused === paused);
				return (
					courses.length > 0 && (
						<section key={String(paused)}>
							<h2>{paused ? "Paused" : "Active"}</h2>
							<CourseList {...props} courses={courses} />
						</section>
					)
				);
			})}
		</>
	);
}

// Refresh estimates across midnight and review boundaries. Only the server delivers lessons.
function useNowMs() {
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 60000);
		return () => clearInterval(timer);
	}, []);
	return now;
}

function Today(props: Props & { navigate: Navigate }) {
	const { state, navigate, bound, bind, open, dispatch } = props;
	const { settings, courses, pending } = state;
	const drafts = state.drafts.filter((d) => !d.editingCourseId);
	const now = useNowMs();
	const active = courses.filter((course) => !course.paused);
	const currentDay = state.day === today(settings, now);
	const spentSeconds = currentDay ? Object.values(state.spent).reduce((a, b) => a + b, 0) : 0;
	const activities = plan(state, now);
	const first = pending ?? activities[0];
	const selected = courses.find(({ course }) => course.id === first?.course);
	const skill = selected?.course.skills.find((skill) => skill.id === first?.skill);
	const due = active.flatMap((course) => Object.values(course.reviews)).filter((review) => review.due <= now).length;
	const dailyMinutes = settings.minutes + (currentDay ? (state.extraSeconds ?? 0) / 60 : 0);
	const done = (currentDay && state.stopped) || dailyMinutes * 60 - spentSeconds < 60;
	function invitation() {
		if (!courses.length)
			return {
				title: "Learn a little. Remember more.",
				note: "Start with something you want to understand. Your tutor will ask one question at a time and give you room to think.",
				label: "Choose a course",
				act: () => navigate("New course"),
			};
		if (!active.length && !pending)
			return {
				title: "Your courses are paused.",
				note: "Everything is saved. Resume a course whenever you’re ready.",
				label: "View courses",
				act: () => navigate("Courses"),
			};
		if (!bound)
			return {
				title: "Meet your tutor",
				note: "Create a private Roam conversation for lessons and feedback. Scheduling stays under your control.",
				label: "Create private tutor",
				act: bind,
			};
		if (pending)
			return pending.question
				? { title: "A question is waiting", note: pending.question, label: "Continue in tutor", act: open }
				: {
						title: "Your lesson is open",
						note: props.status || "Check your private tutor conversation for the opening question.",
						label: "Continue in tutor",
						act: open,
					};
		if (done)
			return {
				title: "That’s enough for today.",
				note: "Let the ideas settle. Come back when you’re ready.",
				label: `Add ${settings.minutes} min today`,
				act: () => dispatch({ kind: "extend" }),
			};
		if (!first)
			return {
				title: "A little breathing room",
				note: "Nothing else is planned right now.",
				label: "Visit conversation",
				act: open,
			};
		const placement = first.kind === "placement";
		return {
			title: skill?.title ?? selected?.course.title,
			note: placement
				? "A few short questions will help us find a comfortable starting point."
				: first.kind === "review"
					? "Try recalling this idea before looking back at your notes."
					: "Explore one idea with your tutor. Ask for a hint whenever you need one.",
			label: placement ? (selected?.placement ? "Continue placement" : "Start placement") : "Start learning",
			act: () => dispatch({ kind: "start", course: first.course }),
		};
	}
	const { title, note, label, act } = invitation();
	return (
		<>
			<div className={styles.lead}>
				<div className={styles.eyebrow}>
					Today · {dailyMinutes} min{first && selected ? ` · ${selected.course.title}` : ""}
				</div>
				<h1>{title}</h1>
				<p>{note}</p>
				<div className={styles.actions}>
					<Button hierarchy={done && !pending ? "secondary" : "primary"} onClick={act}>
						{label}
					</Button>
					{pending && (
						<Button hierarchy="tertiary" onClick={() => dispatch({ kind: "skip" })}>
							Skip question
						</Button>
					)}
					{bound && active.length > 0 && !done && (
						<Button hierarchy="tertiary" onClick={() => dispatch({ kind: "stop" })}>
							Stop for today
						</Button>
					)}
				</div>
			</div>
			{drafts.length > 0 && (
				<div className={styles.row}>
					<strong>
						{drafts.length === 1
							? (drafts[0].course?.title ?? "1 course draft")
							: `${drafts.length} course drafts`}
					</strong>
					<Button onClick={() => navigate("Courses")}>View drafts</Button>
				</div>
			)}
			{active.length > 0 && (
				<section>
					<div className={styles.row}>
						<h2>Today’s plan</h2>
						<span>
							{spentSeconds
								? `About ${Math.ceil(spentSeconds / 60)} of ${dailyMinutes} min used`
								: `${dailyMinutes} min available`}
						</span>
					</div>
					{activities.map((activity, index) => {
						const course = courses.find(({ course }) => course.id === activity.course)?.course;
						return (
							<div key={`${activity.course}:${activity.concept}:${index}`} className={styles.row}>
								<div>
									<strong>{course?.skills.find((skill) => skill.id === activity.skill)?.title}</strong>
									<p>
										{course?.title} · {activity.kind === "new" ? "new idea" : activity.kind}
									</p>
								</div>
								<span>~{Math.round(activity.seconds / 6) / 10} min</span>
							</div>
						);
					})}
					<p>
						{due
							? `${due} ${due === 1 ? "review" : "reviews"} due · We’ll only take what fits.`
							: "No reviews due right now."}
					</p>
				</section>
			)}
			{active.length > 0 && (
				<section>
					<h2>Active courses</h2>
					<CourseList {...props} today courses={active} />
				</section>
			)}
			<section>
				<h2>Delivery</h2>
				<div className={styles.row}>
					<Delivery {...props} />
					<Button hierarchy="tertiary" onClick={() => navigate("Settings")}>
						Settings →
					</Button>
				</div>
			</section>
		</>
	);
}
