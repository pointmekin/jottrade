import {
	expect,
	expectHomeResult,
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

test("Home, calendar and strategy totals agree for one account", async ({
	page,
}) => {
	await signIn(page, SeedUser.Bob);

	await open(page, "/home?period=all");
	const netPnl = await expectHomeResult(page, 2);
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
	// The result and the average, then the latest trade.
	for (const [name, count] of [
		["Key numbers", 2],
		["Latest trades with it", 1],
	] as const)
		await expect(
			performance
				.getByRole("region", { name })
				.getByText("+$15.80", { exact: true }),
		).toHaveCount(count);
	await expect(
		performance.getByRole("region", { name: "Did you follow the plan" }),
	).toBeHidden();
	await open(page, "/insights/habits?period=all");
	await expect(
		page.getByRole("region", { name: "Sizing after a loss" }),
	).toBeVisible();
	await expect(page.getByRole("region", { name: "Plan" })).toBeHidden();
	await open(page, "/trades?period=all&status=CLOSED&adherence=unchecked");
	await expect(page.getByText("Plan: Not checked")).toBeVisible();
	await expectListTotal(page, 2, "-$3.20");

	await open(page, "/insights/performance?period=all");
	await expect(
		page.getByRole("row", { name: /^Open 1 trade: Breakout.*\+\$15\.80/ }),
	).toBeVisible();
	await expect(
		page.getByRole("row", { name: /^Open 1 trade: No strategy.*-\$19\.00/ }),
	).toBeVisible();
});
