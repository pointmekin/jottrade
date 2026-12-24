import { randomUUID } from "node:crypto";
import {
	expect,
	open,
	openTradePage,
	SEED_PASSWORD,
	test,
	tradeRow,
} from "./support";

const BROKEN = "This is trade 4 today, limit 3";
const STORED = "Trades per day: 4 of 3 Broken";
const NOTE = "Planned breakout before the open.";

test.use({ viewport: { width: 375, height: 812 } });

test("the 4th trade over a 3 trades per day rule shows as broken in both paths, the trade keeps the check and the note, and the daily review links the violation", async ({
	page,
}) => {
	// Settings, five forms, the trade page and the review take longer than one default test.
	test.slow();
	// A new user, so no other spec reads or writes these trades.
	const email = `rule-check-${randomUUID()}@jottrade.test`;
	const signUp = await page.request.post("/api/auth/sign-up/email", {
		data: { name: "Rule Check Fixture", email, password: SEED_PASSWORD },
	});
	expect(signUp.ok(), `sign up ${email}`).toBe(true);

	await open(page, "/settings/reviews");
	await page.getByLabel("IANA timezone").fill("UTC");
	await page.getByRole("button", { name: "Save review preferences" }).click();
	await expect(page.getByText("Review preferences saved")).toBeVisible();
	await page.getByRole("link", { name: "Back to Settings" }).click();
	await page.getByRole("link", { name: "Trading rules" }).click();
	await page.getByLabel("Max trades per day").fill("3");
	await page.getByRole("button", { name: "Save rules" }).click();
	await expect(page.getByText(/^Version 1 · since/)).toBeVisible();

	await open(page, "/trades");
	const form = page.getByRole("dialog", { name: "Log trade" });
	const fillForm = async (symbol: string) => {
		await page.getByRole("button", { name: "Log trade" }).click();
		await form.getByRole("textbox", { name: "Symbol" }).fill(symbol);
		await form.getByLabel("Entry", { exact: true }).fill("100");
		await form.getByLabel(/^Size,/).fill("1");
	};
	for (const symbol of ["RULEA", "RULEB", "RULEC"]) {
		await fillForm(symbol);
		await expect(
			form.getByRole("region", { name: "Rule check" }),
		).toContainText("Your rule is fine.");
		await form.getByRole("button", { name: /^Log (trade|anyway)/ }).click();
		await expect(form).toBeHidden();
	}

	await fillForm("RULED");
	await expect(form.getByRole("region", { name: "Rule check" })).toContainText(
		BROKEN,
	);
	await expect(
		form.getByRole("button", { name: "Log anyway, breaks 1 rule" }),
	).toBeEnabled();
	await expect(
		form.getByRole("textbox", { name: "Why take it anyway? (optional)" }),
	).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(form).toBeHidden();

	await page.keyboard.press("ControlOrMeta+k");
	await page.getByRole("combobox").fill("long gold");
	await page.getByRole("option", { name: /Log long XAUUSDM/ }).click();
	const palette = page.getByRole("dialog");
	await palette.getByLabel("Entry price").fill("2000");
	await palette.getByLabel("Quantity (lots)").fill("0.01");
	await expect(
		palette.getByRole("region", { name: "Rule check" }),
	).toContainText(BROKEN);
	await palette.getByLabel("Why take it anyway? (optional)").fill(NOTE);
	await palette.getByRole("button", { name: "Confirm and save" }).click();
	await expect(page.getByText("Trade logged")).toBeVisible();

	await page.reload();
	await openTradePage(page, tradeRow(page, "XAUUSDM"));
	await page
		.getByRole("button", { name: "Rules Trades per day broken" })
		.click();
	const stored = page.getByRole("region", { name: "Rule check at entry" });
	await stored.scrollIntoViewIfNeeded();
	await expect(stored).toContainText(STORED);
	await expect(stored).toContainText(NOTE);
	await expect(stored).toContainText(/Rules v1, .+, UTC/);
	await expect(stored).not.toContainText("Checked again");
	const { pathname } = new URL(page.url());

	await open(page, "/reviews");
	await page.getByRole("button", { name: "The day in numbers" }).click();
	const violations = page.getByRole("region", { name: "Rule violations" });
	await expect(violations).toContainText("Rule violations this day (1)");
	await expect(violations).toContainText("Trades per day: 4 of 3");
	const source = violations.getByRole("link", { name: /^Open trade #/ });
	await source.scrollIntoViewIfNeeded();
	const box = await source.boundingBox();
	expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
	await source.click();
	await expect(page).toHaveURL(new RegExp(`${pathname}$`));
});
