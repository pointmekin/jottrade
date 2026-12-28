import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { expect, open, SEED_PASSWORD, SeedUser, signIn, test } from "./support";

test.describe("a server with sign-up closed", () => {
	test.use({ baseURL: process.env.VERIFY_CLOSED_URL });

	test("no page offers sign-up, already in the HTML", async ({ page }) => {
		const signInHtml = await (await page.request.get("/sign-in")).text();
		expect(signInHtml).toContain('type="email"');
		expect(signInHtml).not.toContain('href="/sign-up"');
		const signUpHtml = await (await page.request.get("/sign-up")).text();
		expect(signUpHtml).toContain("Sign-up is closed on this server.");
		expect(signUpHtml).not.toContain("<form");

		// The build made this page before the server had its value.
		await open(page, "/");
		await page
			.getByRole("link", { name: "Sign in to your journal" })
			.first()
			.click();
		await expect(page.getByLabel("Email")).toBeVisible();
		await expect(page.getByRole("button", { name: /Google/ })).toBeVisible();
		await expect(page.locator('a[href="/sign-up"]')).toHaveCount(0);

		await open(page, "/sign-up");
		await expect(page.getByText("Sign-up is closed")).toBeVisible();
		await expect(page.getByRole("textbox")).toHaveCount(0);
		await page.getByRole("link", { name: "Sign in" }).click();
		await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
	});

	test("a direct call makes no account, and an account still signs in", async ({
		page,
	}) => {
		const response = await page.request.post("/api/auth/sign-up/email", {
			data: {
				name: "Closed",
				email: `closed-${randomUUID()}@jottrade.test`,
				password: SEED_PASSWORD,
			},
		});
		expect(response.status()).toBe(403);
		expect(await response.json()).toMatchObject({ code: "SIGN_UP_CLOSED" });

		await signIn(page, SeedUser.Alice);
		await open(page, "/home");
		await expect(page.getByRole("heading", { name: "Home" })).toBeVisible();
	});
});

test("an unknown value stops the start and names the values", async () => {
	const start = promisify(execFile)("node", [".output/server/index.mjs"], {
		env: { ...process.env, SIGN_UP_MODE: "off", PORT: "0" },
		timeout: 20_000,
	});
	await expect(start).rejects.toMatchObject({
		code: 1,
		stderr: expect.stringContaining(
			'SIGN_UP_MODE must be one of open, first, closed; got "off".',
		),
	});
});
