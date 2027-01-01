import { Button, Field, Input } from "@earendil-works/elanor-react";
import type { Action, State } from "../engine/types.ts";
import styles from "./pidea.module.css";

export type Props = {
	state: State;
	status: string;
	next: number | null;
	bound: boolean;
	pending: boolean;
	error: string;
	dispatch: (action: Action) => void;
	open: () => void;
	bind: () => void;
};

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

export function Delivery({ state: { settings }, next, status, bound }: Props) {
	return (
		<div>
			<strong>{settings.enabled ? `${settings.time} · ${settings.timeZone}` : "Scheduled lessons are off"}</strong>
			{settings.enabled && next !== null && <p>Next check-in: {localTime(next, settings.timeZone)}</p>}
			{!bound && <p>Connect a private tutor to study in Roam.</p>}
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
