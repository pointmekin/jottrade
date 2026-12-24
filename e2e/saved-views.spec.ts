import {
	expect,
	expectListTotal,
	listResult,
	money,
	open,
	SeedUser,
	signIn,
	test,
} from "./support";

// Bob Main (scripts/db/seed-trades.ts): SPY closed on 10 Feb 2026 (+15.80).
// No other spec writes Bob's data or his saved views.
const SCOPE = "period=custom&dateFrom=2026-02-01&dateTo=2026-02-28&symbol=SPY";

test("a saved view survives a reload, opens its account and gives the dashboard the journal totals", async ({
	page,
}) => {
	const name = `Feb SPY ${Date.now()}`;
	await signIn(page, SeedUser.Bob);
	await open(page, `/trades?${SCOPE}`);
	await expectListTotal(page, 1, "+$15.80");

	await page.getByRole("button", { name: "Views", exact: true }).click();
	await page.getByRole("menuitem", { name: "Save current as…" }).click();
	await page.getByLabel("Name").fill(name);
	await page.getByLabel("Always open in Bob Main").check();
	await page.getByRole("button", { name: "Save view" }).click();
	await expect(page.getByText(`View: ${name}`)).toBeVisible();

	await open(page, "/trades");
	await page.getByRole("button", { name: /Bob Main/ }).click();
	await page.getByRole("menuitem", { name: /^Bob Crypto/ }).click();
	await expect(page.getByRole("button", { name: /Bob Crypto/ })).toBeVisible();
	// A trade that is open next to the list does not go to the other account.
	await open(page, "/trades?trade=999999");
	await expect(
		page.getByRole("complementary", { name: "Trade" }),
	).toBeVisible();
	await page.getByRole("button", { name: "Views", exact: true }).click();
	const saved = page.getByRole("menuitem", { name: new RegExp(name) });
	await expect(saved).toContainText(/1 trade$|1 tradeOpens/);
	await saved.click();

	await expect(page).toHaveURL(/symbol=SPY/);
	await expect(page).not.toHaveURL(/trade=/);
	await expect(page.getByRole("button", { name: /Bob Main/ })).toBeVisible();
	await expect(page.getByText(`View: ${name}`)).toBeVisible();
	const count = 1;
	await expectListTotal(page, count, "+$15.80");
	const netPnl = money((await listResult(page).textContent()) ?? "");

	await page.getByRole("link", { name: "Home", exact: true }).first().click();
	await expect(page).toHaveURL(/\/home\?.*savedView=/);
	const summary = page.getByRole("region", { name: "Account summary" });
	await expect(summary.getByText(`Across ${count} trades`)).toBeVisible();
	const dashboardPnl = await summary
		.getByText(/^[+-]\$[\d,.]+$/)
		.first()
		.textContent();
	expect(money(dashboardPnl ?? "")).toBeCloseTo(netPnl, 2);

	await page.getByRole("button", { name: "Views", exact: true }).click();
	await page.getByRole("menuitem", { name: `Delete “${name}”…` }).click();
	await page.getByRole("button", { name: "Delete view" }).click();
	await expect(page.getByText(`View: ${name}`)).toHaveCount(0);
});
