import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, fillOpened, open, SEED_PASSWORD, test } from "./support";

const PLAN = "London breakout, only on the retest.";
const PROMISE = "Wait for the candle to close before entering.";
const NOTE = "Waited for the retest, then took it.";
const today = () => new Date().toISOString().slice(0, 10);
const tomorrow = () =>
	new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

/** A new user with one closed trade today, so no other spec reads or writes these reviews. */
async function signUpWithTrade(page: Page) {
	const email = `reviews-${randomUUID()}@jottrade.test`;
	const response = await page.request.post("/api/auth/sign-up/email", {
		data: { name: "Reviews", email, password: SEED_PASSWORD },
	});
	expect(response.ok(), `sign up ${email}`).toBe(true);

	await open(page, "/trades");
	await page.getByRole("button", { name: "Log trade" }).click();
	const form = page.getByRole("dialog", { name: "Log trade" });
	await form.getByRole("textbox", { name: "Symbol" }).fill("REVIEWED");
	await fillOpened(form, `${today()}T00:00`);
	await form.getByLabel("Entry", { exact: true }).fill("100");
	await form.getByLabel(/^Size,/).fill("1");
	await form.getByText("Closed", { exact: true }).click();
	await form.getByLabel("Exit", { exact: true }).fill("110");
	await form.getByRole("textbox", { name: "Closed" }).fill(`${today()}T00:01`);
	await form.getByRole("button", { name: /^Log (trade|anyway)/ }).click();
	await expect(form).toBeHidden();
}

/** The first visit asks for the time zone before it shows a review. */
async function openFirstReview(page: Page, path = "/reviews") {
	await open(page, path);
	await page.getByLabel("IANA timezone").fill("UTC");
	await page.getByRole("button", { name: "Save review preferences" }).click();
}

const column = (page: Page) =>
	page.getByRole("region", { name: "Review", exact: true });
const lastPromise = (page: Page) =>
	page.getByRole("region", { name: "Last promise" });

test("finish a day, Home counts the review, and the next day shows the promise", async ({
	page,
}) => {
	// Sign-up, a trade, two reviews and Home take longer than one default test.
	test.slow();
	await signUpWithTrade(page);
	await openFirstReview(page);

	const review = column(page);
	const trade = review.getByRole("listitem", { name: /^REVIEWED Long/ });
	const finish = review.getByRole("button", { name: "Finish review" });
	const reopen = review.getByRole("button", { name: "Reopen review" });
	await expect(review.getByText("1 win, 0 losses")).toBeVisible();
	await trade.getByRole("textbox", { name: "Your note" }).fill(NOTE);
	await review.getByLabel("What was the plan?").fill(PLAN);
	await review.getByLabel("One thing to do differently tomorrow").fill(PROMISE);
	const more = review.getByRole("button", { name: "Add another question" });
	await more.click();
	await page.keyboard.press("Escape");
	await expect(more).toBeFocused();
	await more.click();
	await page.getByRole("menuitem", { name: "What did you learn?" }).click();
	const lesson = review.getByLabel("What did you learn?");
	await expect(lesson).toBeFocused();
	await lesson.fill("Mornings work.");

	// The last words are not saved yet: the button saves them, then finishes.
	await finish.click();
	await expect(reopen).toBeVisible();
	await expect(lesson).toHaveValue("Mornings work.");
	await expect(trade).toContainText(NOTE);

	// It is the same note as on the trade page.
	await trade.getByRole("link", { name: "REVIEWED" }).click();
	await expect(page.getByRole("textbox", { name: "Your note" })).toHaveValue(
		NOTE,
	);
	// The finished day reviewed its trades too.
	await expect(page.getByText("Reviewed", { exact: true })).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Mark as not reviewed" }),
	).toBeVisible();

	// The promise is for tomorrow, so Home of today has no focus yet.
	await open(page, "/home");
	const guide = page.getByRole("region", { name: "Get to your first review" });
	await expect(guide).toContainText("3 of 4 steps done");
	await expect(guide.getByRole("link", { name: "Start review" })).toBeHidden();
	await expect(page.getByRole("region", { name: "Result" })).toBeVisible();
	await expect(page.getByRole("region", { name: "Your focus" })).toBeHidden();

	await open(page, `/reviews?kind=DAILY&day=${tomorrow()}`);
	const promise = lastPromise(page);
	await expect(promise).toContainText("you said you would");
	await expect(promise).toContainText(PROMISE);
	await promise.getByRole("button", { name: "Kept it" }).click();
	await expect(promise.getByRole("button", { name: "Undo" })).toBeEnabled();
	await page.reload();
	await expect(promise).toContainText("Kept it");
	await promise.getByRole("button", { name: "Undo" }).click();
	await expect(promise.getByRole("button", { name: "Did not" })).toBeVisible();

	// A day with no trades can be reviewed too.
	await expect(review.getByText(/^No trades on this day\./)).toBeVisible();
	const plan = review.getByLabel("What was the plan?");
	await plan.fill("No trades. Rest.");
	await finish.click();
	await expect(reopen).toBeVisible();
	await page.reload();
	await expect(plan).toHaveValue("No trades. Rest.");
	await reopen.click();
	await expect(finish).toBeVisible();
});

test("the last promises are counted, an undo counts at once, and each opens its review", async ({
	page,
}) => {
	test.slow();
	await signUpWithTrade(page);
	await openFirstReview(page);
	const review = column(page);
	const promise = lastPromise(page);
	const next = review.getByLabel("One thing to do differently tomorrow");
	const words = ["Two trades.", "No news.", "two trades. "];
	for (const [index, text] of words.entries()) {
		await open(page, `/reviews?kind=DAILY&day=2026-08-0${index + 3}`);
		if (index > 0)
			await promise.getByRole("button", { name: "Kept it" }).click();
		await next.fill(text);
		await review.getByRole("button", { name: "Finish review" }).click();
		await expect(
			review.getByRole("button", { name: "Reopen review" }),
		).toBeVisible();
	}
	await expect(review.getByText("You promised this 2 times.")).toBeVisible();

	await open(page, "/reviews?kind=DAILY&day=2026-08-06");
	const line = promise.getByText(/^You kept/);
	await expect(promise).toContainText("two trades.");
	await expect(line).toBeHidden();
	await promise.getByRole("button", { name: "Did not" }).click();
	await expect(line).toHaveText("You kept 2 of your last 3 daily promises.");
	await promise.getByRole("button", { name: "Undo" }).click();
	await expect(line).toBeHidden();
	await promise.getByRole("button", { name: "Kept it" }).click();
	await expect(line).toHaveText("You kept 3 of your last 3 daily promises.");

	await line.focus();
	await page.keyboard.press("Enter");
	const list = promise.getByRole("list", { name: "Your last promises" });
	await expect(list.getByRole("listitem")).toHaveCount(3);
	await page.keyboard.press("Tab");
	await page.keyboard.press("Tab");
	await page.keyboard.press("Enter");
	await expect(next).toHaveValue("No news.");
	await page.goBack();
	await expect(line).toHaveText("You kept 3 of your last 3 daily promises.");
});

test("text typed just before another day opens is still there on the way back", async ({
	page,
}) => {
	test.slow();
	await signUpWithTrade(page);
	await openFirstReview(page);

	const plan = page.getByLabel("What was the plan?");
	const heading = page.getByRole("heading", { level: 2 });
	await expect(plan).toBeVisible();
	const day = (await heading.textContent()) ?? "";
	await plan.fill(PLAN);
	await page.getByRole("button", { name: "Previous day" }).click();
	await expect(heading).not.toHaveText(day);
	await expect(plan).toHaveValue("");
	// A day with no trades gets a row in the list with its first saved words.
	const days = page.getByRole("navigation", { name: "Your days" });
	const emptyDay = days.locator("[aria-current]");
	const emptyDayName = (await emptyDay.textContent()) ?? "";
	await plan.fill("Rest.");
	await page.getByRole("button", { name: "Next day" }).click();
	await expect(heading).toHaveText(day);
	await expect(days.getByRole("link", { name: emptyDayName })).toBeVisible();
	await expect(plan).toHaveValue(PLAN);
	await page.reload();
	await expect(plan).toHaveValue(PLAN);

	// Offline text stays on the device, and is saved after the network is back.
	await page.context().setOffline(true);
	await plan.fill(`${PLAN} Two attempts.`);
	await expect(page.getByText(/^Offline\. Saved on this device/)).toBeVisible();
	await page.context().setOffline(false);
	await expect(page.getByText("Saved", { exact: true })).toBeVisible();
	await page.reload();
	await expect(plan).toHaveValue(`${PLAN} Two attempts.`);
});

test("an old address opens its week, and on a phone the date opens the list", async ({
	page,
}) => {
	test.slow();
	await signUpWithTrade(page);
	await page.setViewportSize({ width: 375, height: 812 });
	// The address of a review from before the list of days.
	await openFirstReview(page, "/reviews?kind=WEEKLY&start=2026-08-03");
	const opener = (week: RegExp) => page.getByRole("button", { name: week });
	await expect(opener(/^Aug 3 . 9/)).toBeVisible();
	await page.getByRole("button", { name: "Next week" }).click();
	await opener(/^Aug 10 . 16/).click();

	const list = page.getByRole("dialog", { name: "Choose what to review" });
	const date = list.getByLabel("Go to date");
	const chosen = list.locator("[aria-current]");
	await expect(date).toHaveValue("2026-08-10");
	await expect(chosen).toContainText("Aug 10");
	await date.fill("2026-07-01");
	await expect(chosen).toContainText("Jun 29");
	await chosen.click();
	await expect(list).toBeHidden();
	await expect(opener(/^Jun 29 . Jul 5/)).toBeVisible();
	const width = await page.evaluate(() => document.body.scrollWidth);
	expect(width).toBeLessThanOrEqual(375);
});
