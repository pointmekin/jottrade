import { vi } from "vitest";

// Stands in for `@/broker/broker-error` in the database tests of a broker:
// vi.mock("@/broker/broker-error", () => import("./broker-error-mock"));
// The local fake has no request limit, so the pauses between requests only add seconds.
const real = await vi.importActual<typeof import("@/broker/broker-error")>(
	"@/broker/broker-error",
);

export const { BrokerError, BrokerErrorCause, noAnswerReason } = real;
export const wait = async () => {};
