import { randomBytes } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startDailyBrokerSync } from "../../scripts/docker/daily-broker-sync";
import { settingsProblems } from "../../scripts/docker/settings";

const COMPLETE = {
	DATABASE_URL: "postgresql://db:5432/jottrade",
	BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
	BETTER_AUTH_URL: "http://localhost:3000",
};

describe("settingsProblems", () => {
	it("accepts a complete server", () => {
		expect(settingsProblems(COMPLETE)).toEqual([]);
	});

	it("names each missing value and says how to make a secret", () => {
		const text = settingsProblems({}).join("\n");
		expect(text).toContain("DATABASE_URL is not set");
		expect(text).toContain("BETTER_AUTH_SECRET is not set");
		expect(text).toContain("openssl rand -hex 32");
		expect(text).toContain("BETTER_AUTH_URL must be the address");
	});

	it.each(["change-me", "better-auth-secret-12345678901234567890"])(
		"refuses the example secret %s and does not show it",
		(secret) => {
			const [problem, ...others] = settingsProblems({
				...COMPLETE,
				BETTER_AUTH_SECRET: secret,
			});
			expect(problem).toContain("openssl rand -hex 32");
			expect(problem).not.toContain(secret);
			expect(others).toEqual([]);
		},
	);

	it.each(["journal.example.com", "localhost:3000"])(
		"refuses the address %s, which has no http",
		(address) => {
			expect(
				settingsProblems({ ...COMPLETE, BETTER_AUTH_URL: address }),
			).toHaveLength(1);
		},
	);
});

describe("startDailyBrokerSync", () => {
	let server: Server;
	const calls: (string | undefined)[] = [];
	beforeEach(async () => {
		vi.useFakeTimers({ toFake: ["setTimeout", "setInterval"] });
		vi.spyOn(console, "log").mockImplementation(() => {});
		calls.length = 0;
		server = createServer((request, response) => {
			calls.push(`${request.url} ${request.headers.authorization}`);
			response.end("{}");
		});
		await new Promise<void>((resolve) =>
			server.listen(0, "127.0.0.1", resolve),
		);
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.restoreAllMocks();
		server.close();
	});

	it("calls the sync one minute after the start, and then each day", async () => {
		const { port } = server.address() as AddressInfo;
		startDailyBrokerSync(`http://127.0.0.1:${port}`, "invented");
		const call = "/api/cron/broker-sync Bearer invented";
		vi.advanceTimersByTime(59_000);
		expect(calls).toEqual([]);
		vi.advanceTimersByTime(1_000);
		await vi.waitFor(() => expect(calls).toEqual([call]));
		vi.advanceTimersByTime(24 * 60 * 60 * 1000);
		await vi.waitFor(() => expect(calls).toEqual([call, call]));
	});
});
