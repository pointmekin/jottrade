import type { Locator, Page } from "@playwright/test";
import {
	expect,
	expectListTotal,
	open,
	SeedUser,
	signIn,
	test,
} from "./support";

// Alice Main USD (scripts/db/seed-trades.ts) has closed trades for Breakout,
// Mean Reversion and no strategy. No spec writes Alice's trades.
async function barCount(bar: Locator) {
	const label = (await bar.getAttribute("aria-label")) ?? "";
	return Number(/^Open (\d+) /.exec(label)?.[1]);
}

const groupBy = (page: Page, group: string) =>
	page
		.getByRole("radiogroup", { name: "Group the result by" })
		.getByText(group, { exact: true })
		.click();

test("a strategy or symbol bar opens the same closed trades in the journal", async ({
	page,
}) => {
	await signIn(page, SeedUser.Alice);
	await open(page, "/insights/performance?period=all");

	const strategyBar = page.getByRole("link", {
		name: /^Open \d+ trades?: Breakout$/,
	});
	const strategyCount = await barCount(strategyBar);
	expect(strategyCount).toBeGreaterThan(1);
	await strategyBar.click();
	await expect(page).toHaveURL(/\/trades\?.*setupId=/);
	await expect(page).toHaveURL(/status=CLOSED/);
	await expect(page.getByText("Strategy: Breakout")).toBeVisible();
	await expectListTotal(page, strategyCount);

	await open(page, "/insights/performance?period=all");
	await groupBy(page, "Symbol");
	const symbolBar = page.getByRole("link", {
		name: /^Open \d+ trades?: AAPL$/,
	});
	const symbolCount = await barCount(symbolBar);
	await symbolBar.focus();
	await page.keyboard.press("Enter");
	await expect(page).toHaveURL(/symbol=AAPL/);
	await expect(page).toHaveURL(/symbolMatch=exact/);
	await expect(page.getByText("Symbol is AAPL")).toBeVisible();
	await expectListTotal(page, symbolCount);
});

test("a month opens its trades with the same result, also outside the chosen days", async ({
	page,
}) => {
	await signIn(page, SeedUser.Alice);
	await open(page, "/insights/performance?period=all");
	const region = page.getByRole("region", { name: "Each month" });
	await expect(region.getByRole("table")).toBeVisible();
	const march = region.getByRole("link", { name: /^Mar 2026,/ });
	const facts = ((await march.getAttribute("aria-label")) ?? "").split(", ");
	const count = facts.find((fact) => fact.includes("closed trade")) ?? "";
	await march.click();
	await expect(page).toHaveURL(/dateFrom=2026-03-01&dateTo=2026-03-31/);
	await expectListTotal(page, Number.parseInt(count, 10), facts[1]);

	// The seed trades are older than the default period.
	await page.setViewportSize({ width: 390, height: 844 });
	await open(page, "/insights/performance");
	await expect(region.getByRole("table")).toBeHidden();
	await expect(region.getByRole("link", { name: /^Mar 2026,/ })).toBeVisible();
});

const ROW = /^Open (\d+) trades?: /;

test("every row of Insights opens the same number of closed trades, with its period", async ({
	page,
}) => {
	// About 30 rows, each with its own page.
	test.slow();
	await signIn(page, SeedUser.Alice);
	await open(page, "/insights/performance?period=all");
	const rows: { href: string; count: number }[] = [];
	const collect = async () => {
		const links = page.getByRole("main").getByRole("link", { name: ROW });
		await expect(links.first()).toBeVisible();
		for (const link of await links.all()) {
			const href = (await link.getAttribute("href")) ?? "";
			if (!rows.some((row) => row.href === href))
				rows.push({ href, count: await barCount(link) });
		}
	};
	for (const group of [
		"Strategy",
		"Symbol",
		"Session",
		"Weekday",
		"Hour",
		"Side",
	]) {
		await groupBy(page, group);
		await collect();
	}

	await page
		.getByRole("navigation", { name: "Insights" })
		.getByRole("link", { name: "Habits" })
		.click();
	await expect(page).toHaveURL(/period=all/);
	await expect(
		page.getByRole("heading", { name: "Order in the day" }),
	).toBeVisible();
	await collect();

	expect(rows.some(({ href }) => href.includes("habit=day-1"))).toBe(true);
	expect(rows.some(({ href }) => href.includes("session="))).toBe(true);
	for (const { href, count } of rows) {
		expect(href).toContain("period=all");
		await page.goto(href);
		await expectListTotal(page, count);
	}

	// The new filters are chips that go away.
	await page.goto("/trades?period=all&session=NEW_YORK&habit=day-1");
	await page.getByRole("button", { name: "Clear session filter" }).click();
	await page.getByRole("button", { name: "Clear habit filter" }).click();
	await expect(page).not.toHaveURL(/session=|habit=/);
});

test.describe("on a phone", () => {
	test.use({
		viewport: { width: 390, height: 844 },
		hasTouch: true,
		isMobile: true,
	});

	test("all six groups of the result are in view", async ({ page }) => {
		await signIn(page, SeedUser.Alice);
		await open(page, "/insights/performance?period=all");
		const groups = page.getByRole("radiogroup", {
			name: "Group the result by",
		});
		for (const name of [
			"Strategy",
			"Symbol",
			"Session",
			"Weekday",
			"Hour",
			"Side",
		])
			await expect(groups.getByText(name, { exact: true })).toBeInViewport({
				ratio: 1,
			});
		await groupBy(page, "Side");
		await expect(page.getByRole("link", { name: /: Long$/ })).toBeVisible();
	});
});
