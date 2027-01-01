export function check(ok: unknown, message: string): asserts ok {
	if (!ok) throw new Error(message);
}

export function text(value: unknown, maxLength: number, optional = false): string {
	check(
		typeof value === "string" && value.length <= maxLength && (optional || value.trim()),
		`Expected ${optional ? "" : "non-empty "}text of at most ${maxLength} characters.`,
	);
	return value.trim();
}

export function integer(value: unknown, min: number, max: number): number {
	check(
		typeof value === "number" && Number.isInteger(value) && value >= min && value <= max,
		`Choose a whole number between ${min} and ${max}.`,
	);
	return value;
}

export function flag(value: unknown): boolean {
	check(typeof value === "boolean", "Expected true or false.");
	return value;
}
