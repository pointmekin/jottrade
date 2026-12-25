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
	constructor(
		message: string,
		readonly isKeyProblem = false,
		readonly reason: BrokerErrorCause | null = null,
	) {
		super(message);
		this.name = "BrokerError";
	}
}

export const wait = (ms: number) =>
	new Promise((resolve) => setTimeout(resolve, ms));
