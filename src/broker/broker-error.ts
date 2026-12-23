/** A problem that the user can read. `isKeyProblem` means that a retry cannot work until the user changes the key. */
export class BrokerError extends Error {
	constructor(
		message: string,
		readonly isKeyProblem = false,
	) {
		super(message);
		this.name = "BrokerError";
	}
}

export const wait = (ms: number) =>
	new Promise((resolve) => setTimeout(resolve, ms));
