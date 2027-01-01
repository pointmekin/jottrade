import { randomUUID } from "node:crypto";
import { RULES_DISCLAIMER } from "../src/lib/risk-rules";
import { expect, fillOpened, open, SEED_PASSWORD, test } from "./support";

test.use({ viewport: { width: 375, height: 812 } });

test("a user saves two rule versions on a phone, and they stay after a reload", async ({
	page,
}) => {
	// A new user, so no other spec reads or writes these rules.
	const email = `rules-${randomUUID()}@jottrade.test`;
	const signUp = await page.request.post("/api/auth/sign-up/email", {
		data: { name: "Rules Fixture", email, password: SEED_PASSWORD },
	});
	expect(signUp.ok(), `sign up ${email}`).toBe(true);

	await open(page, "/settings/rules");
	await page.getByRole("link", { name: "Choose your review timezone" }).click();
	await page.getByLabel("IANA timezone").fill("UTC");
	await page.getByRole("button", { name: "Save review preferences" }).click();
	await expect(page.getByText("Review preferences saved")).toBeVisible();
	await page.getByRole("link", { name: "Back to Settings" }).click();
	await page.getByRole("link", { name: "Trading rules" }).click();

	const tradesPerDay = page.getByLabel("Max trades per day");
	const dailyLoss = page.getByLabel("Daily loss limit");
	const save = page.getByRole("button", { name: "Save rules" });
	await tradesPerDay.fill("3");
	await save.click();
	await expect(page.getByText(/^Version 1 · since/)).toBeVisible();

	await dailyLoss.fill("500");
	await save.click();
	await expect(page.getByText(/^Version 2 · since/)).toBeVisible();
	await expect(page.getByText(/days end at midnight UTC$/)).toBeVisible();

	await page.reload();
	await expect(page.getByText(/^Version 2 · since/)).toBeVisible();
	await expect(tradesPerDay).toHaveValue("3");
	await expect(dailyLoss).toHaveValue("500");
	const disclaimer = page.getByRole("note");
	await disclaimer.scrollIntoViewIfNeeded();
	await expect(disclaimer).toHaveText(RULES_DISCLAIMER);
	await expect(disclaimer).toBeInViewport();
});

test("a required stop warns, does not block the save, and counts the break", async ({
	page,
}) => {
	// Sign-up, settings, a trade and Insights take longer than one default test.
	test.slow();
	const email = `required-stop-${randomUUID()}@jottrade.test`;
	const signUp = await page.request.post("/api/auth/sign-up/email", {
		data: { name: "Required Stop", email, password: SEED_PASSWORD },
	});
	expect(signUp.ok(), `sign up ${email}`).toBe(true);
	await open(page, "/settings/reviews");
	await page.getByLabel("IANA timezone").fill("UTC");
	await page.getByRole("button", { name: "Save review preferences" }).click();
	await expect(page.getByText("Review preferences saved")).toBeVisible();

	await open(page, "/settings/rules");
	const rule = page.getByRole("checkbox", { name: "Every trade needs a stop" });
	await rule.check();
	await page.getByRole("button", { name: "Save rules" }).click();
	await expect(page.getByText(/^Version 1 · since/)).toBeVisible();
	await page.reload();
	await expect(rule).toBeChecked();

	await open(page, "/trades");
	await page.getByRole("button", { name: "Log trade" }).click();
	const form = page.getByRole("dialog", { name: "Log trade" });
	await form.getByRole("textbox", { name: "Symbol" }).fill("NOSTOP");
	await form.getByLabel("Entry", { exact: true }).fill("100");
	await form.getByLabel(/^Size,/).fill("1");
	const check = form.getByRole("region", { name: "Rule check" });
	await expect(check).toContainText(
		"This trade has no stop, and your rule needs one",
	);
	await form.getByLabel("Stop", { exact: true }).fill("99");
	await expect(check).toContainText("Your rule is fine.");
	await form.getByLabel("Stop", { exact: true }).fill("");
	await form.getByRole("button", { name: "Log anyway, breaks 1 rule" }).click();
	await expect(form).toBeHidden();

	await open(page, "/insights/rules");
	await page
		.getByRole("button", { name: "Show 1 break of Required stop" })
		.click();
	await expect(
		page.getByRole("list", { name: "Rule violations" }).getByRole("listitem"),
	).toContainText("Required stop: no stop");
	await expect(page.getByText(RULES_DISCLAIMER)).toBeVisible();
});

test("the rules about open positions warn, do not block the save, and count the break", async ({
	page,
}) => {
	// Sign-up, settings, two trades and Insights take longer than one default test.
	test.slow();
	const email = `open-positions-${randomUUID()}@jottrade.test`;
	const signUp = await page.request.post("/api/auth/sign-up/email", {
		data: { name: "Open Positions", email, password: SEED_PASSWORD },
	});
	expect(signUp.ok(), `sign up ${email}`).toBe(true);
	await open(page, "/settings/reviews");
	await page.getByLabel("IANA timezone").fill("UTC");
	await page.getByRole("button", { name: "Save review preferences" }).click();
	await expect(page.getByText("Review preferences saved")).toBeVisible();

	await open(page, "/settings/rules");
	const limit = page.getByLabel("Max open positions for one symbol and side");
	const noAdds = page.getByRole("checkbox", {
		name: "No adds to a losing trade",
	});
	await limit.fill("1");
	await noAdds.check();
	await page.getByRole("button", { name: "Save rules" }).click();
	await expect(page.getByText(/^Version 1 · since/)).toBeVisible();
	await page.reload();
	await expect(limit).toHaveValue("1");
	await expect(noAdds).toBeChecked();

	await open(page, "/trades");
	const form = page.getByRole("dialog", { name: "Log trade" });
	const check = form.getByRole("region", { name: "Rule check" });
	const fillTrade = async (entry: string, openedAt: Date) => {
		await page.getByRole("button", { name: "Log trade" }).click();
		await form.getByRole("textbox", { name: "Symbol" }).fill("ADDS");
		await fillOpened(form, openedAt.toISOString().slice(0, 16));
		await form.getByLabel("Entry", { exact: true }).fill(entry);
		await form.getByLabel(/^Size,/).fill("1");
	};
	// This trade is older than the rules. It is open, so it still counts for the next one.
	await fillTrade("100", new Date(Date.now() - 2 * 60 * 60_000));
	await form.getByRole("button", { name: "Log trade" }).click();
	await expect(form).toBeHidden();

	await fillTrade("95", new Date());
	await expect(check).toContainText(
		"This is open position 2 for this symbol and side, limit 1",
	);
	await expect(check).toContainText(
		"This adds to a losing trade: entry 95, average 100",
	);
	await form.getByLabel("Entry", { exact: true }).fill("105");
	await expect(check).toContainText("The other rule is fine.");
	await form.getByLabel("Entry", { exact: true }).fill("95");
	await form
		.getByRole("button", { name: "Log anyway, breaks 2 rules" })
		.click();
	await expect(form).toBeHidden();

	await open(page, "/insights/rules");
	await page
		.getByRole("button", { name: "Show 1 break of Open positions per symbol" })
		.click();
	await expect(
		page.getByRole("list", { name: "Rule violations" }).getByRole("listitem"),
	).toContainText("Open positions per symbol: 2 of 1");
	await expect(
		page.getByRole("button", {
			name: "Show 1 break of No adds to a losing trade",
		}),
	).toBeVisible();
});
