import { randomUUID } from "node:crypto";
import { base32 } from "@better-auth/utils/base32";
import { createOTP } from "@better-auth/utils/otp";
import { expect, open, test } from "./support";

const PASSWORD = "jottrade-two-factor-password";

function totpCode(setupKey: string) {
	return createOTP(new TextDecoder().decode(base32.decode(setupKey))).totp();
}

test("a user turns on two-factor, signs in with a recovery code and turns it off", async ({
	page,
}) => {
	const email = `two-factor-${randomUUID()}@jottrade.test`;
	const response = await page.request.post("/api/auth/sign-up/email", {
		data: { name: "Two-Factor Fixture", email, password: PASSWORD },
	});
	expect(response.ok(), `sign up ${email}`).toBe(true);

	await open(page, "/settings/security");
	await page.getByLabel("Confirm with your password").fill(PASSWORD);
	await page.getByRole("button", { name: "Set up two-factor" }).click();
	const setupKey = await page.getByLabel("Setup key").inputValue();
	const codes = await page
		.getByRole("list", { name: "Recovery codes" })
		.getByRole("listitem")
		.allInnerTexts();
	expect(codes).toHaveLength(10);
	await page.getByLabel("Code from the app").fill(await totpCode(setupKey));
	await page.getByRole("button", { name: "Turn on" }).click();
	await expect(
		page.getByText("Two-factor authentication is on."),
	).toBeVisible();

	const openCodeStep = async (next: string) => {
		await page.context().clearCookies();
		await open(page, `/sign-in?next=${encodeURIComponent(next)}`);
		await page.getByLabel("Email").fill(email);
		await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
		await page.getByRole("button", { name: "Sign in", exact: true }).click();
		await expect(
			page.getByRole("heading", { name: "Two-factor authentication" }),
		).toBeVisible();
	};
	const useCode = async (code: string) => {
		await page.getByRole("button", { name: "Use a recovery code" }).click();
		await page.getByLabel("Recovery code").fill(code);
		await page.getByRole("button", { name: "Verify" }).click();
	};
	await openCodeStep("//example.com");
	await expect(page).toHaveURL(/\/two-factor$/);
	// The address of the code step can be changed too.
	await open(page, `/two-factor?next=${encodeURIComponent("//example.com")}`);
	await useCode(codes[0]);
	await expect(page.getByRole("heading", { name: "Home" })).toBeVisible();
	await openCodeStep("/calendar");
	await useCode(codes[1]);
	await expect(page.getByRole("heading", { name: "Calendar" })).toBeVisible();

	await open(page, "/settings/security");
	await page.getByLabel("Confirm with your password").fill(PASSWORD);
	await page.getByRole("button", { name: "Turn off" }).click();
	await expect(
		page.getByText("Two-factor authentication is off."),
	).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Set up two-factor" }),
	).toBeVisible();
});
