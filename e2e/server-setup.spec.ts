import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import {
	expect,
	open,
	openTradePage,
	SEED_PASSWORD,
	SeedUser,
	signIn,
	test,
	tradeRow,
} from "./support";

const google = (page: Page) =>
	page.getByRole("button", { name: /with Google$/ });

async function askSomethingVague(page: Page) {
	await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
	const field = page.getByRole("combobox", { name: "Find or ask" });
	await expect(async () => {
		await page.keyboard.press("ControlOrMeta+k");
		await expect(field).toBeVisible({ timeout: 1000 });
	}).toPass();
	await field.fill("something vague here");
	await expect(page.getByText(/^No trade in .* matches/)).toBeVisible();
}

/** The main server: scripts/verify/run.ts gives it invented values after the build. */
test("a server with the values offers each service and sends no value", async ({
	page,
}) => {
	const bodies: Promise<string>[] = [];
	page.on("response", (response) => {
		if (/json|html|javascript/.test(response.headers()["content-type"] ?? ""))
			bodies.push(response.text().catch(() => ""));
	});
	for (const path of ["/sign-in", "/sign-up"]) {
		await open(page, path);
		await expect(google(page)).toBeEnabled();
		await expect(page.getByText("or with email")).toBeVisible();
	}
	await open(page, "/forgot-password");
	await expect(
		page.getByRole("button", { name: "Send reset link" }),
	).toBeVisible();

	await signIn(page, SeedUser.Alice);
	await open(page, "/home");
	await askSomethingVague(page);
	await expect(page.getByText("Interpret with Gemini")).toBeVisible();

	const sent = (await Promise.all(bodies)).join("\n");
	expect(sent).toContain("Sign in with Google");
	expect(sent).not.toMatch(/sentinel-|no-reply@jottrade\.test/);
});

test("the Google button stays while a person types after a sign-out", async ({
	page,
}) => {
	const response = await page.request.post("/api/auth/sign-up/email", {
		data: {
			name: "Setup Fixture",
			email: `setup-${randomUUID()}@jottrade.test`,
			password: SEED_PASSWORD,
		},
	});
	expect(response.ok()).toBe(true);
	await open(page, "/home");
	await expect(page.getByRole("heading", { name: "Home" })).toBeVisible();
	await page
		.getByRole("button", { name: /Default|Main/ })
		.first()
		.click();
	await page.getByRole("menuitem", { name: "Sign out" }).click();
	await expect(google(page)).toBeEnabled();

	// Without a connection, only an answer that the page already holds can show the button.
	await page.context().setOffline(true);
	await page.getByLabel("Email").fill("someone@jottrade.test");
	await expect(google(page)).toBeVisible();
});

test.describe("a server without the values", () => {
	test.use({ baseURL: process.env.VERIFY_BARE_URL });

	for (const path of ["/sign-in", "/sign-up"])
		test(`${path} has only the email form, already in the HTML`, async ({
			page,
		}) => {
			const html = await (await page.request.get(path)).text();
			expect(html).toContain('type="email"');
			expect(html).not.toMatch(/with Google|or with email/);

			// From the prerendered landing page, the browser asks for the setup itself.
			await open(page, "/");
			const link = path === "/sign-in" ? "Sign in" : "Start a journal";
			await page.getByRole("banner").getByRole("link", { name: link }).click();
			await expect(page.getByLabel("Email")).toBeVisible();
			await expect(google(page)).toHaveCount(0);
		});

	test("half of the Google values is no Google provider", async ({ page }) => {
		const response = await page.request.post("/api/auth/sign-in/social", {
			data: { provider: "google", callbackURL: "/home" },
		});
		expect(response.status()).toBe(404);
	});

	test("the reset page says who can help, and each email gets the same answer", async ({
		page,
	}) => {
		await open(page, "/sign-in");
		await page.getByRole("link", { name: "Forgot password?" }).click();
		await expect(
			page.getByText(/cannot send email.*Ask the person who runs this server/),
		).toBeVisible();
		await expect(page.getByRole("textbox")).toHaveCount(0);

		const answers: string[] = [];
		for (const email of [SeedUser.Alice, "nobody@jottrade.test"]) {
			const response = await page.request.post(
				"/api/auth/request-password-reset",
				{ data: { email, redirectTo: "/reset-password" } },
			);
			answers.push(`${response.status()} ${await response.text()}`);
		}
		expect(answers[0]).toMatch(/^400 .*RESET_PASSWORD_DISABLED/);
		expect(answers[1]).toBe(answers[0]);
	});

	test("Find or ask has no Gemini, and a trade offers no upload", async ({
		page,
	}) => {
		await signIn(page, SeedUser.Alice);
		await open(page, "/trades?period=all");
		await openTradePage(page, tradeRow(page, "AAPL").first());
		await expect(page.getByText(/no storage for screenshots/)).toBeVisible();
		await expect(page.getByText(/Drop a chart here/)).toHaveCount(0);

		await askSomethingVague(page);
		await expect(page.getByText(/Gemini/)).toHaveCount(0);
	});
});
