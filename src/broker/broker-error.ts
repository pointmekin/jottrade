/** A cause that a caller handles in its own way. */
export const BrokerErrorCause = {
	RateLimit: "RATE_LIMIT",
	/** The broker does not know the instrument, or has no history for the time. */
	NoData: "NO_DATA",
} as const;
export type BrokerErrorCause =
	(typeof BrokerErrorCause)[keyof typeof BrokerErrorCause];

/** A problem that the user can read. `isKeyProblem` means that a retry cannot work until the user changes the key. */
export class BrokerError extends Error {
	/** The request and the answer for the server log. It never holds a key or an account number. */
	detail: string | null = null;

	constructor(
		message: string,
		readonly isKeyProblem = false,
		readonly reason: BrokerErrorCause | null = null,
	) {
		super(message);
		this.name = "BrokerError";
	}

	withDetail(detail: string) {
		this.detail = detail;
		return this;
	}
}

/** Why no answer came: "TimeoutError", or the code of a connection problem such as "ECONNRESET". */
export function noAnswerReason(error: unknown): string {
	if (!(error instanceof Error)) return "unknown";
	const code = (error.cause as { code?: unknown } | undefined)?.code;
	return typeof code === "string" ? code : error.name;
}

export const wait = (ms: number) =>
	new Promise((resolve) => setTimeout(resolve, ms));
