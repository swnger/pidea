import { Button, Field, Input } from "@earendil-works/elanor-react";
import type { Action, State } from "../engine/types.ts";
import styles from "./pidea.module.css";

type Tutor = {
	bound: boolean;
	open: () => void;
	bind: () => void;
};

export type Props = Tutor & {
	state: State;
	status: string;
	next: number | null;
	pending: boolean;
	error: string;
	dispatch: (action: Action) => void;
	forCourse?: (id: string) => Tutor;
	organize?: () => Promise<{ moved: number; skipped: number } | undefined>;
	resetCourse?: (course: string, kind: "restart" | "delete") => void;
};

export function tutorFor(props: Props, id: string): Tutor {
	return props.forCourse?.(id) ?? props;
}

export function localTime(instantMs: number, timeZone: string) {
	return new Intl.DateTimeFormat(undefined, {
		timeZone,
		weekday: "short",
		month: "short",
		day: "numeric",
		hour: "numeric",
		minute: "2-digit",
	}).format(instantMs);
}

export function Delivery(props: Props) {
	const {
		state: { settings, courses },
		next,
		status,
	} = props;
	const missing = courses.some(({ course, paused }) => !paused && !tutorFor(props, course.id).bound);
	return (
		<div>
			<strong>{settings.enabled ? `${settings.time} · ${settings.timeZone}` : "Scheduled lessons are off"}</strong>
			{settings.enabled && next !== null && <p>Next check-in: {localTime(next, settings.timeZone)}</p>}
			{missing && <p>Connect a private tutor for each active course in Courses → Details.</p>}
			{status && <p>{status}</p>}
		</div>
	);
}

export function Entry({
	label,
	value,
	onChange,
	numeric = false,
	list,
}: {
	label: string;
	value: string;
	onChange: (text: string) => void;
	numeric?: boolean;
	list?: string;
}) {
	return (
		<Field.Root>
			<Field.Label>{label}</Field.Label>
			<Input
				value={value}
				inputMode={numeric ? "numeric" : "text"}
				autoCapitalize="none"
				list={list}
				spellCheck={false}
				onValueChange={onChange}
			/>
		</Field.Root>
	);
}

export function Target({ value, change }: { value: number; change: (level: number) => void }) {
	return (
		<fieldset className={styles.group}>
			<legend>Learning goal</legend>
			<div className={styles.actions}>
				{[4, 5].map((level) => (
					<Button
						key={level}
						aria-pressed={level === value}
						hierarchy={level === value ? "secondary" : "tertiary"}
						onClick={() => change(level)}
					>
						{level === 4 ? "4 · Apply independently" : "5 · Teach others"}
					</Button>
				))}
			</div>
		</fieldset>
	);
}
