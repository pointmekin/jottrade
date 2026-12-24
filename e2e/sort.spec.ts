import {
	expect,
	open,
	SeedUser,
	signIn,
	test,
	tradeLinks,
	tradeRow,
} from "./support";

// Sam Main (scripts/db/seed-trades.ts): 55 trades. NFLX (+$500.00) is the
// oldest, so the default order by day shows it on page 2. No spec
// writes Sam's data.
test("a sort by result brings the largest trade to page 1 and turns the days off", async ({
	page,
}) => {
	await signIn(page, SeedUser.Sam);
	await open(page, "/trades?period=all&page=2");
	await expect(tradeRow(page, "NFLX")).toBeVisible();
	await expect(
		page.getByRole("rowheader", { name: /2025/ }).first(),
	).toBeVisible();

	await page.getByRole("button", { name: "Sort by result" }).click();

	await expect(page).toHaveURL(/sort=netPnl/);
	await expect(page).toHaveURL(/page=1(&|$)/);
	await expect(
		page.getByRole("columnheader", { name: /result/i }),
	).toHaveAttribute("aria-sort", "descending");
	await expect(tradeLinks(page).first()).toContainText("NFLX");
	await expect(tradeRow(page, "NFLX")).toContainText("+$500.00");
	await expect(page.getByRole("rowheader")).toHaveCount(0);
	await expect(
		page.getByText("Sorted by result, largest first."),
	).toBeVisible();

	await page.getByRole("button", { name: "Back to days" }).click();
	await expect(page.getByRole("rowheader").first()).toBeVisible();
	await expect(page).not.toHaveURL(/sort=/);
});
