const UNIQUE_VIOLATION = "23505";
const DIVISION_BY_ZERO = "22012";

const codeOf = (value: unknown) =>
	typeof value === "object" && value !== null && "code" in value
		? value.code
		: undefined;

const hasCode = (error: unknown, code: string) =>
	codeOf(error) === code ||
	codeOf(error instanceof Error ? error.cause : undefined) === code;

export const isUniqueViolation = (error: unknown) =>
	hasCode(error, UNIQUE_VIOLATION);

/** A batch divides by zero on purpose, to roll back when a check fails. */
export const isDivisionByZero = (error: unknown) =>
	hasCode(error, DIVISION_BY_ZERO);
