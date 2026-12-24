import {
	expect,
	expectListTotal,
	money,
	open,
	SeedUser,
	signIn,
	test,
} from "./support";

// Bob Main (scripts/db/seed-trades.ts) has two closed trades in February 2026:
// SPY with the Breakout strategy (+15.80) and QQQ without a strategy (-19.00).
const BREAKOUT_PNL = 15.8;
const UNASSIGNED_PNL = -19;

test("dashboard, calendar and strategy totals agree for one account", async ({
	page,
}) => {
	await signIn(page, SeedUser.Bob);

	await open(page, "/home?period=all");
	const summary = page.getByRole("region", { name: "Account summary" });
	await expect(summary.getByText("Across 2 trades")).toBeVisible();
	const netPnl = money(
		(await summary
			.getByText(/^[+-]\$[\d,.]+$/)
			.first()
			.textContent()) ?? "",
	);
	expect(netPnl).toBeCloseTo(BREAKOUT_PNL + UNASSIGNED_PNL, 2);

	await open(page, "/calendar?year=2026&month=2");
	const days = page.getByRole("button", { name: /net P&L/ });
	await expect(days).toHaveCount(2);
	const labels = await days.evaluateAll((cells) =>
		cells.map((cell) => cell.getAttribute("aria-label") ?? ""),
	);
	// "Tuesday, February 10, 2026, 1 trade, net P&L +$16"
	const parts = labels.map((label) => label.split(", ").slice(-2));
	const dayTrades = parts.map(([trades]) => Number.parseInt(trades, 10));
	const dayPnl = parts.map(([, pnl]) => money(pnl));
	expect(dayTrades.reduce((sum, count) => sum + count, 0)).toBe(2);
	// Calendar cells round to whole units.
	expect(
		Math.abs(dayPnl.reduce((sum, pnl) => sum + pnl, 0) - netPnl),
	).toBeLessThanOrEqual(1);

	// The old address keeps the period.
	await open(page, "/strategies?period=all");
	await expect(page).toHaveURL(/\/insights\/strategies\?.*period=all/);
	await page.getByRole("button", { name: /^Breakout/ }).click();
	const performance = page.getByRole("region", {
		name: "Breakout",
		exact: true,
	});
	// The average, the result and the latest trade.
	await expect(performance.getByText("+$15.80", { exact: true })).toHaveCount(
		3,
	);
	await performance
		.getByRole("button", { name: "Plan adherence, spread and symbols" })
		.click();

	const adherence = performance.getByRole("region", { name: "Plan adherence" });
	await expect(
		adherence.getByRole("listitem", { name: "Followed" }),
	).toContainText("No trades");
	await adherence.getByRole("link", { name: "Open 1 trade" }).click();
	await expect(page).toHaveURL(/adherence=unchecked/);
	await expect(page).toHaveURL(/period=all/);
	await expect(page.getByText("Plan: Not checked")).toBeVisible();
	await expectListTotal(page, 1, "+$15.80");

	await open(page, "/insights/performance?period=all");
	await expect(
		page.getByRole("row", { name: /^Open 1 Breakout trades.*\+\$15\.80/ }),
	).toBeVisible();
	await expect(
		page.getByRole("row", { name: /^Open 1 No strategy trades.*-\$19\.00/ }),
	).toBeVisible();
});
