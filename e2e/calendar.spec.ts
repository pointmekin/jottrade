import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { Client } from "pg";
import {
	expect,
	money,
	open,
	SEED_PASSWORD,
	SeedUser,
	signIn,
	test,
} from "./support";

const FEBRUARY = "/calendar?year=2026&month=2";
const MONTH = { name: "Month", exact: true } as const;
const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];

/** A row without a result is a pending trade. */
type Row = [close: string, netPnl: number | null, note?: string];

/** A new user, because no other spec may see its trades or its week start. */
async function signUpWithTrades(page: Page, weekStartsOn: number, rows: Row[]) {
	const email = `calendar-${randomUUID()}@jottrade.test`;
	const signUp = await page.request.post("/api/auth/sign-up/email", {
		data: { name: "Calendar Fixture", email, password: SEED_PASSWORD },
	});
	expect(signUp.ok(), `sign up ${email}`).toBe(true);
	const database = new Client({
		connectionString: process.env.VERIFY_DATABASE_URL,
	});
	await database.connect();
	await database.query(
		`UPDATE portfolios SET review_week_starts_on = $2, review_timezone = 'UTC'
		 WHERE user_id = (SELECT id FROM "user" WHERE email = $1)`,
		[email, weekStartsOn],
	);
	for (const [close, netPnl, note] of rows)
		await database.query(
			`INSERT INTO trades (user_id, portfolio_id, symbol, side, status, entry_date, exit_date, net_pnl, notes)
			 SELECT user_id, id, 'BTCUSD', 'LONG', $5, $2::timestamp - interval '1 hour', $2::timestamp, $3, $4
			 FROM portfolios WHERE user_id = (SELECT id FROM "user" WHERE email = $1)`,
			[
				email,
				close,
				netPnl,
				note ?? null,
				netPnl === null ? "PENDING" : "CLOSED",
			],
		);
	await database.end();
}

async function closedTotal(page: Page) {
	const line = page.getByText(/closed, net P&L/);
	await expect(line).toBeVisible();
	return (await line.textContent()) ?? "";
}

test.use({ timezoneId: "UTC" });

test("the day, the week and the month open the same totals in Trades", async ({
	page,
}) => {
	await signIn(page, SeedUser.Bob);
	// Bob Main: SPY +15.80 on 10 February and QQQ -19.00 on 11 February.
	await open(page, FEBRUARY);
	await page.getByRole("button", { name: /February 10/ }).click();
	const panel = page.getByRole("region", { name: "Chosen day" });
	await expect(
		panel.getByRole("heading", { name: "Tuesday, Feb 10" }),
	).toBeVisible();
	await expect(panel.getByText("1 trade, 1 won")).toBeVisible();
	await panel.getByRole("link", { name: "Open in Trades" }).click();
	expect(await closedTotal(page)).toContain(
		"1 trade, 1 closed, net P&L +$15.80",
	);
	await expect(page).toHaveURL(/dateFrom=2026-02-10&dateTo=2026-02-10/);

	await page.goBack();
	await expect(
		panel.getByRole("heading", { name: "Tuesday, Feb 10" }),
	).toBeVisible();
	const week = page.getByRole("link", { name: /^Week, Feb 9 – Feb 15/ });
	expect(
		money(
			(await week.getAttribute("aria-label"))?.match(/P&L (\S+)\. /)?.[1] ?? "",
		),
	).toBeCloseTo(-3.2, 2);
	await week.click();
	expect(await closedTotal(page)).toContain(
		"2 trades, 2 closed, net P&L -$3.20",
	);

	await open(page, `${FEBRUARY}&symbol=SPY`);
	await page
		.getByRole("link", { name: /^Month, net P&L \+\$15\.80 over 1 day/ })
		.click();
	await expect(page).toHaveURL(/symbol=SPY/);
	expect(await closedTotal(page)).toContain("1 closed, net P&L +$15.80");
});

test("the month of Calendar does not change the period of another page", async ({
	page,
}) => {
	await signIn(page, SeedUser.Bob);
	await open(page, "/calendar?year=2026&month=2&period=7d");
	await page.getByRole("button", { name: "Previous month" }).click();
	await expect(
		page.getByRole("heading", { name: "January 2026" }),
	).toBeVisible();
	await page.getByRole("link", { name: "Trades", exact: true }).first().click();
	await expect(page).toHaveURL(/\/trades\?.*period=7d/);
	await expect(page).not.toHaveURL(/dateFrom|month=/);
});

test("a day opens from the keyboard, and the arrow keys skip a weekend without trades", async ({
	page,
}) => {
	await signUpWithTrades(page, 1, [
		["2026-02-06T15:00:00", 120, "Waited for the retest."],
		["2026-02-09T15:00:00", -80],
	]);
	await open(page, FEBRUARY);
	const month = page.getByRole("region", MONTH);
	await expect(month.getByText("Monday")).toBeVisible();
	await expect(month.getByText("Saturday")).toHaveCount(0);
	const chosen = page.getByRole("button", { name: /February 9/ });
	await expect(chosen).toHaveAttribute("aria-pressed", "true");

	const next = page.getByRole("button", { name: "Next month" });
	await next.focus();
	await page.keyboard.press("Enter");
	await expect(page.getByRole("heading", { name: "March 2026" })).toBeVisible();
	await expect(next).toBeFocused();
	await page.getByRole("button", { name: "Previous month" }).press("Enter");

	await chosen.focus();
	await page.keyboard.press("ArrowLeft");
	const friday = page.getByRole("button", { name: /Friday, February 6/ });
	await expect(friday).toBeFocused();
	await page.keyboard.press("Enter");
	const panel = page.getByRole("region", { name: "Chosen day" });
	await expect(panel.getByText("Waited for the retest.")).toBeVisible();
	await expect(panel.getByText("+$120.00").first()).toBeVisible();
	await expect(friday).toBeFocused();
	await expect(page).toHaveURL(/day=2026-02-06/);
	await page.reload({ waitUntil: "domcontentloaded" });
	await expect(
		panel.getByRole("heading", { name: "Friday, Feb 6" }),
	).toBeVisible();
});

test("on a phone the week starts on Sunday, seven days fit at 320px and the panel is under the month", async ({
	page,
}) => {
	await page.setViewportSize({ width: 320, height: 640 });
	await signUpWithTrades(page, 0, [
		["2026-02-07T15:00:00", 12890.5],
		["2026-02-08T15:00:00", -1540.25],
		["2026-02-09T15:00:00", -15230.75],
		["2026-02-10T15:00:00", null],
	]);
	await open(page, FEBRUARY);
	const month = page.getByRole("region", MONTH);
	await expect(month.getByText(/^Sun/)).toBeVisible();
	const names = await month
		.locator("[data-day]")
		.evaluateAll((days) =>
			days
				.slice(0, 7)
				.map((day) => day.getAttribute("aria-label")?.split(",")[0]),
		);
	expect(names).toEqual(["Sunday", ...WEEKDAYS, "Saturday"]);

	await expect(month.getByText("Pending")).toBeVisible();
	const layout = await page.evaluate(() => ({
		page: document.documentElement.scrollWidth,
		days: [...document.querySelectorAll("[data-day]")].map((day) => {
			const box = day.getBoundingClientRect();
			return { left: box.left, right: box.right };
		}),
		cut: [...document.querySelectorAll("[data-day] .truncate")].filter(
			(text) => text.scrollWidth > text.clientWidth,
		).length,
	}));
	expect(layout.page).toBeLessThanOrEqual(320);
	expect(layout.cut).toBe(0);
	for (const day of layout.days) {
		expect(day.left).toBeGreaterThanOrEqual(0);
		expect(day.right).toBeLessThanOrEqual(320);
	}
	const lastDay = await page
		.getByRole("button", { name: /February 28/ })
		.boundingBox();
	const panel = await page
		.getByRole("region", { name: "Chosen day" })
		.boundingBox();
	expect(panel?.y).toBeGreaterThan((lastDay?.y ?? 0) + (lastDay?.height ?? 0));
});

test("a month that does not load can be tried again", async ({ page }) => {
	await signIn(page, SeedUser.Bob);
	let isDown = true;
	await page.route("**/_serverFn/**", async (route) => {
		if (isDown && decodeURIComponent(route.request().url()).includes('"month"'))
			await route.abort();
		else await route.continue();
	});
	await open(page, FEBRUARY);
	await expect(page.getByText("The month did not load.")).toBeVisible({
		timeout: 20_000,
	});
	isDown = false;
	await page
		.getByRole("region", MONTH)
		.getByRole("button", { name: "Try again" })
		.first()
		.click();
	await expect(page.getByRole("button", { name: /February 10/ })).toBeVisible();
});
