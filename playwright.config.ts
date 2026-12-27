import { defineConfig, devices } from "@playwright/test";

// `npm run verify` (scripts/verify/run.ts) sets these after it prepares a
// disposable database and a production build. See docs/quality-gate.md.
const baseURL = process.env.VERIFY_BASE_URL;
const bareURL = process.env.VERIFY_BARE_URL;
if (!baseURL || !bareURL) {
	throw new Error("Run the browser suite with `npm run verify`.");
}
const isCI = Boolean(process.env.CI);

const server = (url: string, env: Record<string, string> = {}) => ({
	command: "node .output/server/index.mjs",
	url: `${url}/sign-in`,
	env,
	reuseExistingServer: false,
	timeout: 60_000,
	stdout: "pipe" as const,
	stderr: "pipe" as const,
});

export default defineConfig({
	testDir: "e2e",
	outputDir: "test-results",
	timeout: 30_000,
	expect: { timeout: 10_000 },
	fullyParallel: true,
	forbidOnly: isCI,
	retries: 0,
	workers: isCI ? 2 : undefined,
	reporter: [
		["list"],
		["html", { open: "never", outputFolder: "playwright-report" }],
	],
	use: {
		baseURL,
		// Fixed zone and locale, so calendar days and money text are stable.
		timezoneId: "UTC",
		locale: "en-US",
		trace: "retain-on-failure",
		screenshot: "only-on-failure",
	},
	projects: [
		{
			name: "chromium",
			testIgnore: /baseline\.spec\.ts/,
			// The headless shell crashed on the dashboard in local runs; full Chromium does not.
			use: { ...devices["Desktop Chrome"], channel: "chromium" },
		},
		{
			name: "baseline",
			testMatch: /baseline\.spec\.ts/,
			dependencies: ["chromium"],
			use: { ...devices["Desktop Chrome"], channel: "chromium" },
		},
	],
	webServer: [
		server(baseURL),
		// e2e/server-setup.spec.ts: the same build with no optional service, and half of Google.
		server(bareURL, {
			PORT: new URL(bareURL).port,
			BETTER_AUTH_URL: bareURL,
			GOOGLE_CLIENT_SECRET: "",
			GEMINI_API_KEY: "",
			RESEND_API_KEY: "",
			EMAIL_FROM: "",
		}),
	],
});
