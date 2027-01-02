import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { Client } from "pg";
import { expect, open, SEED_PASSWORD, test, tradeRow } from "./support";

const BANGKOK = "Asia/Bangkok";
// In Bangkok: Tuesday 10 March 10:00, Wednesday 11 March 01:00 and 10:00.
const ROWS = [
	["DAYONE", "2026-03-10 03:00", 10],
	["NIGHT", "2026-03-10 18:00", -100],
	["DAYTWO", "2026-03-11 03:00", 20],
] as const;

/** A new user, so no other spec reads or writes this account. */
async function signUpWithNightTrade(page: Page, dayEndsAt: number) {
	const email = `trading-day-${randomUUID()}@jottrade.test`;
	const response = await page.request.post("/api/auth/sign-up/email", {
		data: { name: "Trading Day", email, password: SEED_PASSWORD },
	});
	expect(response.ok(), `sign up ${email}`).toBe(true);
	const database = new Client({
		connectionString: process.env.VERIFY_DATABASE_URL,
	});
	await database.connect();
	const {
		rows: [account],
	} = await database.query(
		`UPDATE portfolios SET review_timezone = $2, review_week_starts_on = 1, day_ends_at = $3
		 WHERE user_id = (SELECT id FROM "user" WHERE email = $1) RETURNING id, user_id`,
		[email, BANGKOK, dayEndsAt],
	);
	for (const [symbol, close, netPnl] of ROWS)
		await database.query(
			`INSERT INTO trades (user_id, portfolio_id, symbol, side, status, entry_date, exit_date, net_pnl)
			 VALUES ($1, $2, $3, 'LONG', 'CLOSED', $4, $4, $5)`,
			[account.user_id, account.id, symbol, close, netPnl],
		);
	await database.query(
		`INSERT INTO risk_rule_versions (user_id, portfolio_id, version, rules, timezone, day_ends_at, effective_from)
		 VALUES ($1, $2, 1, '{"v":1,"maxTradesPerDay":1}', $3, $4, '2026-01-01')`,
		[account.user_id, account.id, BANGKOK, dayEndsAt],
	);
	await database.end();
}

const MARCH = "/calendar?year=2026&month=3";
const calendarDay = (page: Page, day: number) =>
	page.getByRole("button", { name: new RegExp(`March ${day}, 2026`) });
const heading = (page: Page, day: string) =>
	page.getByRole("row", { name: new RegExp(day) });

async function expectNightOnTuesday(page: Page) {
	await open(page, MARCH);
	await expect(calendarDay(page, 10)).toHaveAccessibleName(
		/2 trades.*-\$90\.00/,
	);
	await expect(calendarDay(page, 11)).toHaveAccessibleName(
		/1 trade.*\+\$20\.00/,
	);
	await open(page, "/trades?period=all");
	await expect(heading(page, "Tue Mar 10")).toContainText("-$90.00");
	await expect(tradeRow(page, "NIGHT")).toContainText("01:00");
	await open(page, "/reviews?kind=DAILY&day=2026-03-10");
	const review = page.getByRole("region", { name: "Review", exact: true });
	await expect(review.getByRole("listitem", { name: /^NIGHT/ })).toBeVisible();
}

test.describe("on a device in the time zone of the account", () => {
	test.use({ timezoneId: BANGKOK });

	test("a new end of the day moves the trade at 01:00, and explains the draft and the rules", async ({
		page,
	}) => {
		test.slow();
		await signUpWithNightTrade(page, 0);
		await open(page, MARCH);
		await expect(calendarDay(page, 11)).toHaveAccessibleName(
			/2 trades.*-\$80\.00/,
		);

		await open(page, "/reviews?kind=DAILY&day=2026-03-11");
		const review = page.getByRole("region", { name: "Review", exact: true });
		await review.getByLabel("What was the plan?").fill("Only the retest.");
		await expect(review.getByText(/^Saved/)).toBeVisible();

		await open(page, "/settings/reviews");
		const hour = page.getByLabel("My trading day ends at");
		await expect(hour).toHaveValue("0");
		await hour.selectOption({ label: "05:00" });
		await expect(
			page.getByText(/^A trade at 01:00 on .+ counts on /),
		).toBeVisible();
		const changes = page.getByRole("region", { name: "What changes" });
		await expect(changes).toContainText("1 of 3 trades counts on another day");
		await expect(changes).toContainText("version 2");
		await expect(changes).toContainText("1 review draft uses the new day");
		await page.getByRole("button", { name: "Save review preferences" }).click();
		await expect(page.getByText("Review preferences saved")).toBeVisible();
		await page.reload();
		await expect(hour).toHaveValue("5");

		await expectNightOnTuesday(page);
		await open(page, "/reviews?kind=DAILY&day=2026-03-11");
		const notice = page.getByRole("region", {
			name: "Your trading day changed",
		});
		await expect(notice).toContainText("It now ends at 05:00 Asia/Bangkok");
		await expect(review.getByLabel("What was the plan?")).toHaveValue(
			"Only the retest.",
		);
		await notice.getByRole("link", { name: /Mar 10/ }).click();
		await expect(page).toHaveURL(/day=2026-03-10/);

		await open(page, "/settings/rules");
		await expect(
			page.getByText(/Days end at 05:00 Asia\/Bangkok/),
		).toBeVisible();
	});
});

test.describe("on a device in another time zone", () => {
	test.use({ timezoneId: "America/New_York" });

	test("every page uses the day of the account when it does not end at midnight", async ({
		page,
	}) => {
		test.slow();
		await signUpWithNightTrade(page, 5);
		await expectNightOnTuesday(page);
		await open(page, "/home?period=all");
		await expect(
			page.getByRole("link", { name: /NIGHT/ }).first(),
		).toBeVisible();
		await expect(page.getByText("Mar 10").first()).toBeVisible();
		await open(page, "/insights/performance?period=all");
		await page
			.getByRole("radiogroup", { name: "Group the result by" })
			.getByText("Hour", { exact: true })
			.click();
		await expect(page.getByText("Clock hours in Asia/Bangkok")).toBeVisible();
		await expect(
			page.getByRole("row", { name: /Open 1 trade: 01:00/ }),
		).toBeVisible();
	});

	test("the setting says which pages use which zone when the day ends at midnight", async ({
		page,
	}) => {
		await signUpWithNightTrade(page, 0);
		await open(page, "/settings/reviews");
		await expect(
			page.getByText(/use the time zone of this device, America\/New_York/),
		).toBeVisible();
	});
});
