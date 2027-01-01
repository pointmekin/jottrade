import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	readAiConnections,
	readServerSetup,
	readSignUpMode,
} from "@/lib/server-setup";

const SERVICES = [
	{
		service: "google",
		names: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
	},
	{ service: "gemini", names: ["GEMINI_API_KEY"] },
	{
		service: "screenshots",
		names: ["GCP_BUCKET_NAME", "GCP_SERVICE_ACCOUNT_KEY"],
	},
	{ service: "email", names: ["RESEND_API_KEY", "EMAIL_FROM"] },
] as const;
const NOTHING = {
	google: false,
	gemini: false,
	screenshots: false,
	email: false,
	aiConnections: false,
};
const PARTS = SERVICES.filter(({ names }) => names.length > 1).flatMap(
	({ service, names }) =>
		names.map((missing) => ({
			service,
			missing,
			present: names.filter((name) => name !== missing),
		})),
);

const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

beforeEach(() => {
	vi.stubEnv("NODE_ENV", "production");
	for (const name of SERVICES.flatMap(({ names }) => names))
		vi.stubEnv(name, "");
	vi.stubEnv("AI_CONNECTIONS", "");
	vi.stubEnv("BETTER_AUTH_URL", "");
});
afterEach(() => {
	vi.unstubAllEnvs();
	warn.mockClear();
});

describe("readServerSetup", () => {
	it("has no service and logs nothing without values", () => {
		expect(readServerSetup()).toEqual(NOTHING);
		expect(warn).not.toHaveBeenCalled();
	});

	it.each(SERVICES)(
		"has $service with all its values",
		({ service, names }) => {
			for (const name of names) vi.stubEnv(name, "invented-value");
			expect(readServerSetup()).toEqual({ ...NOTHING, [service]: true });
			expect(warn).not.toHaveBeenCalled();
		},
	);

	it.each(PARTS)(
		"has no $service without $missing, and logs that name only",
		({ missing, present }) => {
			for (const name of present) vi.stubEnv(name, "invented-value");
			expect(readServerSetup()).toEqual(NOTHING);
			expect(warn).toHaveBeenCalledOnce();
			const [message] = warn.mock.calls[0];
			expect(message).toContain(`${missing} is not set`);
			expect(message).not.toContain("invented-value");
		},
	);

	it("has email in development, where the log holds the reset link", () => {
		vi.stubEnv("NODE_ENV", "development");
		expect(readServerSetup()).toEqual({ ...NOTHING, email: true });
	});
});

describe("readSignUpMode", () => {
	it.each([
		[undefined, "open"],
		["", "open"],
		["open", "open"],
		["first", "first"],
		["closed", "closed"],
	])("reads %j as %s", (value, mode) => {
		vi.stubEnv("SIGN_UP_MODE", value);
		expect(readSignUpMode()).toBe(mode);
	});

	it.each(["Closed", "off", " first"])("refuses %j", (value) => {
		expect(() => readSignUpMode(value)).toThrow(
			`SIGN_UP_MODE must be one of open, first, closed; got "${value}".`,
		);
	});
});

// eslint-disable-next-line sonarjs/no-clear-text-protocols -- the test shows that this address is refused.
const HOME_NETWORK = "http://192.168.1.20:3000";

describe("readAiConnections", () => {
	it.each([undefined, "", "off"])(
		"is off with %j, also with HTTPS",
		(value) => {
			vi.stubEnv("BETTER_AUTH_URL", "https://journal.example.com");
			vi.stubEnv("AI_CONNECTIONS", value);
			expect(readAiConnections()).toBe(false);
			expect(warn).not.toHaveBeenCalled();
		},
	);

	it.each([
		"https://journal.example.com",
		"http://localhost:3000",
		"http://127.0.0.1:3000",
	])("is on at %j when the owner turned it on", (address) => {
		vi.stubEnv("BETTER_AUTH_URL", address);
		expect(readAiConnections("on")).toBe(true);
		expect(warn).not.toHaveBeenCalled();
	});

	it.each([HOME_NETWORK, "http://localhost.example.com", ""])(
		"stays off at %j, and says why",
		(address) => {
			vi.stubEnv("BETTER_AUTH_URL", address);
			expect(readAiConnections("on")).toBe(false);
			expect(warn).toHaveBeenCalledOnce();
		},
	);

	it("refuses another value", () => {
		expect(() => readAiConnections("true")).toThrow(
			'AI_CONNECTIONS must be one of on, off; got "true".',
		);
	});
});
