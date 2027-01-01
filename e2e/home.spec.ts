import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { Client } from "pg";
import {
	expect,
	open,
	SEED_PASSWORD,
	SeedUser,
	signIn,
	test,
	tradeLinks,
} from "./support";

const PROMISE = "Wait for the candle to close before entering.";
const DAY_MS = 86_400_000;
const yesterday = () =>
	new Date(Date.now() - DAY_MS).toISOString().slice(0, 10);

/** A new user with the review timezone UTC, two open trades (one is old) and an old loss, so no other spec reads or writes them. */
async function signUpWithTrades(page: Page) {
	const email = `home-${randomUUID()}@jottrade.test`;
	const signUp = await page.request.post("/api/auth/sign-up/email", {
		data: { name: "Home Fixture", email, password: SEED_PASSWORD },
	});
	expect(signUp.ok(), `sign up ${email}`).toBe(true);
	const database = new Client({
		connectionString: process.env.VERIFY_DATABASE_URL,
	});
	await database.connect();
	await database.query(
		`UPDATE portfolios SET review_timezone = 'UTC', review_week_starts_on = 1
		 WHERE user_id = (SELECT id FROM "user" WHERE email = $1)`,
		[email],
	);
	await database.query(
		`INSERT INTO trades (user_id, portfolio_id, symbol, side, status, quantity, entry_price, entry_date, exit_price, exit_date, net_pnl)
		 SELECT p.user_id, p.id, t.symbol, 'LONG', t.status, 1, 100, t.entry_date, t.exit_price, t.exit_date, t.net_pnl
		 FROM portfolios p JOIN "user" u ON u.id = p.user_id,
			(VALUES
				('OLDOPEN', 'OPEN', timestamp '2023-01-05 10:00', null::numeric, null::timestamp, null::numeric),
				('NEWOPEN', 'OPEN', now()::timestamp - interval '1 minute', null, null, null),
				('LOSER', 'CLOSED', timestamp '2024-01-05 10:00', 90, timestamp '2024-01-05 11:00', -10)
			) AS t(symbol, status, entry_date, exit_price, exit_date, net_pnl)
		 WHERE u.email = $1`,
		[email],
	);
	await database.end();
}

const focus = (page: Page) => page.getByRole("region", { name: "Your focus" });
const today = (page: Page) => page.getByRole("region", { name: "Today" });

test("Kept it on Home is the answer in the review of today, and Undo works in both places", async ({
	page,
}) => {
	test.slow();
	await signUpWithTrades(page);
	await open(page, `/reviews?kind=DAILY&day=${yesterday()}`);
	const review = page.getByRole("region", { name: "Review", exact: true });
	await review.getByLabel("One thing to do differently tomorrow").fill(PROMISE);
	await review.getByRole("button", { name: "Finish review" }).click();
	await expect(
		review.getByRole("button", { name: "Reopen review" }),
	).toBeVisible();

	await open(page, "/home");
	await expect(focus(page)).toContainText(PROMISE);
	await focus(page).getByRole("button", { name: "Kept it" }).click();
	await expect(focus(page)).toContainText("Kept today");
	await expect(
		focus(page).getByRole("button", { name: "Undo" }),
	).not.toHaveAttribute("aria-disabled", "true");

	await open(page, "/reviews?kind=DAILY");
	const promise = page.getByRole("region", { name: "Last promise" });
	await expect(promise).toContainText("Kept it");
	await promise.getByRole("button", { name: "Undo" }).click();
	await expect(promise.getByRole("button", { name: "Did not" })).toBeVisible();

	await open(page, "/home");
	await focus(page).getByRole("button", { name: "Not today" }).click();
	await expect(focus(page)).toContainText("Not today. It is noted");
	const undo = focus(page).getByRole("button", { name: "Undo" });
	await expect(undo).not.toHaveAttribute("aria-disabled", "true");
	await undo.click();
	await expect(
		focus(page).getByRole("button", { name: "Kept it" }),
	).toBeVisible();
	await page.reload();
	await expect(
		focus(page).getByRole("button", { name: "Kept it" }),
	).toBeVisible();
});

test("the open positions are the Open group of Trades, whatever the period and the filters are", async ({
	page,
}) => {
	await signUpWithTrades(page);
	await open(page, "/home?period=7d&symbol=NOTHING");
	const positions = page.getByRole("list", { name: "Open positions" });
	await expect(positions.getByRole("listitem")).toHaveCount(2);
	await expect(positions).toContainText("OLDOPEN");
	await expect(
		page.getByRole("heading", { name: "No closed trades match these filters" }),
	).toBeVisible();

	const position = positions.getByRole("button", { name: /^OLDOPEN/ });
	await position.click();
	await expect(position).toHaveAttribute("aria-expanded", "true");
	await page.getByRole("link", { name: "Open, 2. Show in Trades" }).click();
	await expect(page).toHaveURL(/\/trades\?.*status=OPEN/);
	await expect(tradeLinks(page)).toHaveCount(2);
});

test("a prop challenge shows the overall room on Home and in Log trade", async ({
	page,
}) => {
	test.slow();
	await signUpWithTrades(page);
	await open(page, "/home");
	await expect(today(page)).toContainText("No daily loss limit yet.");
	await expect(today(page)).not.toContainText("overall");

	await open(page, "/settings/accounts");
	const edit = page.getByRole("button", { name: /^Edit / });
	const form = page.getByRole("dialog");
	const save = form.getByRole("button", { name: "Save changes" });
	await edit.click();
	await form.getByText("Prop challenge limits").click();
	await form.getByLabel("Overall loss limit").fill("1000");
	await save.click();
	await expect(form).toBeHidden();
	await open(page, "/home");
	await expect(today(page)).toContainText(
		"Your overall room needs the starting balance of this account.",
	);

	await today(page).getByRole("link", { name: "Edit account" }).click();
	await edit.click();
	await form.getByLabel("Starting balance").fill("10000");
	await save.click();
	await expect(form).toBeHidden();
	await open(page, "/home");
	// The limit of 1000 minus the closed loss of 10.
	await expect(today(page)).toContainText("$990.00 left overall.");
	await today(page)
		.getByRole("button", { name: /^Today/ })
		.hover();
	await expect(page.getByRole("tooltip")).toContainText(
		"They cannot stop orders at your broker or guarantee prop-firm compliance.",
	);
	await page.mouse.move(0, 0);

	await page.getByRole("button", { name: "Log trade" }).click();
	const log = page.getByRole("dialog", { name: "Log trade" });
	await log.getByLabel("Symbol", { exact: true }).fill("AAPL");
	await log.getByLabel("Entry", { exact: true }).fill("100");
	await log.getByLabel("Size, units").fill("2");
	await log.getByLabel("Stop", { exact: true }).fill("90");
	await log.getByLabel("Quote currency").fill("USD");
	const overall = log.getByRole("region", { name: "Overall loss limit" });
	await expect(overall).toContainText("left overall if this trade stops out.");
	await expect(overall).toContainText("cannot stop orders at your broker");
	await page.keyboard.press("Escape");

	// The trades of this account only lost, so the lowest balance is still where it started.
	await open(page, "/settings/accounts");
	await edit.click();
	await form
		.getByLabel("The overall limit")
		.selectOption({ label: "Moves up at the end of each day" });
	await save.click();
	await expect(form).toContainText("Choose where the limit stops.");
	await form
		.getByLabel("Where it stops moving")
		.selectOption({ label: "At the starting balance" });
	await save.click();
	await expect(form).toBeHidden();
	await open(page, "/home");
	await expect(today(page)).toContainText(
		"$990.00 left overall. The lowest balance allowed is $9,000.00. It moves up after a day that ends above $10,000.00.",
	);
});

test("Home keeps today when the period and the filters change", async ({
	page,
}) => {
	await signIn(page, SeedUser.Alice);
	await open(page, "/home?period=all");
	const figure = today(page).getByRole("button", { name: /^Today/ });
	const before = await figure.textContent();
	await open(page, "/home?period=custom&dateFrom=2026-02-01&symbol=AAPL");
	await expect(
		page.getByText(/^Today, Open and Balance ignore the filters/),
	).toBeVisible();
	await expect(figure).toHaveText(before ?? "");
});

for (const width of [375, 1280]) {
	test(`a failed load on Home is not $0, and each part can be tried again at ${width}px`, async ({
		page,
	}) => {
		await page.setViewportSize({ width, height: 900 });
		await signIn(page, SeedUser.Alice);
		let isDown = true;
		await page.route("**/_serverFn/**", async (route) => {
			if (!isDown) return route.continue();
			const response = await route.fetch();
			const body = await response.text();
			// Only the list of accounts loads.
			if (body.includes("isDefault")) await route.fulfill({ response, body });
			else await route.abort();
		});
		await open(page, "/home?period=all&symbol=AAPL");
		const parts = ["Today", "Result", "Open", "Worth a look", "Latest trades"];
		// React Query tries three times before it gives up.
		for (const name of parts)
			await expect(
				page.getByRole("region", { name, exact: true }).getByRole("alert"),
			).toContainText("did not load.", { timeout: 20_000 });
		await expect(page.getByRole("main")).not.toContainText("$0");
		await expect(page.getByRole("main")).not.toContainText("Nothing");

		isDown = false;
		for (const name of parts) {
			const part = page.getByRole("region", { name, exact: true });
			await part.getByRole("button", { name: "Try again" }).click();
			await expect(part.getByRole("alert")).toHaveCount(0);
		}
		await expect(page).toHaveURL(/period=all&symbol=AAPL/);
		await expect(
			page.getByRole("region", { name: "Key numbers" }),
		).toBeVisible();
	});
}
