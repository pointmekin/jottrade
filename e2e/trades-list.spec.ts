import { randomUUID } from "node:crypto";
import {
	expect,
	expectListTotal,
	fillOpened,
	money,
	open,
	SEED_PASSWORD,
	SeedUser,
	signIn,
	test,
	tradeLinks,
	tradePanel,
	tradeRow,
} from "./support";

// Sam Main (scripts/db/seed-trades.ts): 55 closed trades. No spec writes Sam's data.
test("the filters open on demand, show their counts and leave from the page title", async ({
	page,
}) => {
	await signIn(page, SeedUser.Sam);
	await open(page, "/trades?period=all");
	await expectListTotal(page, 55);
	const filter = page.getByRole("button", { name: /^Filter/ });
	await expect(
		page.getByRole("button", { name: "Side", exact: true }),
	).toHaveCount(0);
	await filter.click();
	await page.getByRole("button", { name: "Side", exact: true }).click();
	const long = page.getByRole("menuitemcheckbox", { name: /^Long/ });
	await expect(long).toContainText("trades");
	const count = Number(/\d+/.exec(await long.innerText())?.[0]);
	await long.click();
	await expect(page).toHaveURL(/side=LONG/);
	await expectListTotal(page, count);

	await page.getByRole("button", { name: "Clear side filter" }).click();
	await expectListTotal(page, 55);
	await page.getByRole("textbox", { name: "Symbol" }).fill("NOSUCH");
	await expect(
		page.getByRole("heading", { name: "No trades match these filters" }),
	).toBeVisible();
	await page.getByRole("button", { name: "Clear filters" }).last().click();
	await expectListTotal(page, 55);
});

test("a failed load is not an empty journal, and Retry keeps the filters", async ({
	page,
}) => {
	await signIn(page, SeedUser.Sam);
	let isDown = true;
	await page.route("**/_serverFn/**", (route) =>
		isDown &&
		decodeURIComponent(route.request().url()).includes('"adherence"') &&
		route.request().method() === "GET"
			? route.abort()
			: route.continue(),
	);
	await open(page, "/trades?period=all&symbol=NFLX");
	const alert = page.getByRole("alert").filter({ hasText: "Your trades" });
	await expect(alert).toBeVisible({ timeout: 20_000 });
	await expect(page.getByText(/No trades/)).toHaveCount(0);
	isDown = false;
	await alert.getByRole("button", { name: "Retry" }).click();
	await expect(tradeRow(page, "NFLX")).toBeVisible();
	await expect(page).toHaveURL(/symbol=NFLX/);
});

test("old addresses of deposits and adjustments open them in Settings", async ({
	page,
}) => {
	await signIn(page, SeedUser.Alice);
	for (const view of ["funding", "adjustments"]) {
		await open(page, `/trades?view=${view}`);
		await expect(page).toHaveURL(
			new RegExp(`/settings/accounts\\?entries=${view}$`),
		);
	}
});

test("an open trade from before the period stays on top, and its day total comes after it closes", async ({
	page,
}) => {
	const signUp = await page.request.post("/api/auth/sign-up/email", {
		data: {
			name: "Old open trade",
			email: `open-${randomUUID()}@jottrade.test`,
			password: SEED_PASSWORD,
		},
	});
	expect(signUp.ok()).toBe(true);
	await open(page, "/trades");
	const form = page.getByRole("dialog", { name: "Log trade" });
	await page.getByRole("button", { name: "Log trade" }).click();
	await form.getByRole("textbox", { name: "Symbol" }).fill("OLDOPEN");
	await fillOpened(form, "2025-01-06T08:00");
	await form.getByLabel("Entry", { exact: true }).fill("100");
	await form.getByLabel(/^Size,/).fill("1");
	await form.getByRole("button", { name: /^Log (trade|anyway)/ }).click();
	await expect(form).toBeHidden();

	await expect(
		page.getByRole("rowheader", {
			name: /^Open\s*1 opened before these days$/,
		}),
	).toBeVisible();
	await expect(tradeRow(page, "OLDOPEN")).toContainText("Jan 6, 2025");
	await expectListTotal(page, 0);
	await tradeLinks(page).click();
	await expect(tradePanel(page)).toContainText("Open since");
});

test("the day headings add up to the total of the list", async ({ page }) => {
	await signIn(page, SeedUser.Sam);
	await open(page, "/trades?period=all&symbol=QQQ");
	const totals = new Map<string, number>();
	for (const number of [1, 2]) {
		await expect(page.getByText(`Page ${number} of 2`)).toBeVisible();
		const headings = page
			.getByRole("row")
			.filter({ has: page.getByRole("rowheader") });
		for (const heading of await headings.all()) {
			const name = await heading
				.getByRole("rowheader")
				.locator("span")
				.first()
				.innerText();
			totals.set(
				name,
				money(await heading.getByRole("cell").nth(3).innerText()),
			);
		}
		if (number === 1)
			await page.getByRole("button", { name: "Next page" }).click();
	}
	const sum = [...totals.values()].reduce((all, value) => all + value, 0);
	const total = page.locator("p", { hasText: "Result of the closed trades" });
	expect(money((await total.textContent()) ?? "")).toBeCloseTo(sum, 2);
});

test("More columns shows only where the list has room for them", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1024, height: 800 });
	await signIn(page, SeedUser.Sam);
	await open(page, "/trades?period=all");
	await expect(tradeLinks(page)).toHaveCount(50);
	const menu = page.getByRole("button", { name: "Columns and order" });
	const item = page.getByRole("menuitemcheckbox", { name: "More columns" });
	await menu.click();
	await item.click();
	await expect(
		page.getByRole("columnheader", { name: "Entry", exact: true }),
	).toBeVisible();

	await tradeLinks(page).first().click();
	await expect(tradePanel(page)).toBeVisible();
	await menu.click();
	await expect(
		page.getByRole("menuitem", { name: "Select trades" }),
	).toBeVisible();
	await expect(item).toHaveCount(0);
});

test("a selection goes on over the pages of the list", async ({ page }) => {
	await signIn(page, SeedUser.Sam);
	await open(page, "/trades?period=all");
	const bar = page.getByRole("region", { name: "Bulk edit selected trades" });
	await tradeLinks(page).first().focus();
	await page.keyboard.press("Space");
	await expect(bar).toContainText("1 selected");
	await page.getByRole("button", { name: "Next page" }).click();
	await expect(tradeLinks(page)).toHaveCount(5);
	await tradeLinks(page).first().focus();
	await page.keyboard.press("Space");
	await expect(bar).toContainText("2 selected");
});

for (const width of [320, 375, 390]) {
	test.describe(`on a phone of ${width}px`, () => {
		test.use({
			viewport: { width, height: 800 },
			hasTouch: true,
			isMobile: true,
		});

		test("the list sorts, selects and opens a trade without sideways scroll", async ({
			page,
		}) => {
			const expectNoOverflow = async () =>
				expect(
					await page.evaluate(
						() => document.documentElement.scrollWidth - window.innerWidth,
					),
				).toBe(0);
			await signIn(page, SeedUser.Sam);
			await open(page, "/trades?period=all");
			await expect(tradeLinks(page)).toHaveCount(50);
			await expectNoOverflow();

			const menu = page.getByRole("button", { name: "Columns and order" });
			await menu.click();
			await expect(
				page.getByRole("menuitemcheckbox", { name: "More columns" }),
			).toHaveCount(0);
			await page.getByRole("menuitemradio", { name: "Result" }).click();
			await expect(tradeLinks(page).first()).toContainText("NFLX");
			const result = tradeRow(page, "NFLX").getByText("+$500.00");
			await expect(result).toBeInViewport({ ratio: 1 });
			await page.reload();
			await expect(
				page.getByText("Sorted by result, largest first."),
			).toBeVisible();

			await menu.click();
			await page.getByRole("menuitem", { name: "Select trades" }).click();
			await tradeLinks(page).first().click();
			const bar = page.getByRole("region", {
				name: "Bulk edit selected trades",
			});
			await expect(bar).toContainText("1 selected");
			await expectNoOverflow();
			const nav = await page
				.getByRole("navigation", { name: "Main" })
				.boundingBox();
			const box = await bar.boundingBox();
			expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(
				nav?.y ?? 0,
			);
			await bar.getByRole("button", { name: "Select this page" }).click();
			await expect(bar).toContainText("50 selected");
			await bar.getByRole("button", { name: "Select all 55" }).click();
			await expect(bar).toContainText("55 selected");
			await bar.getByRole("button", { name: "Clear selection" }).click();
			await expect(bar).toHaveCount(0);

			await tradeLinks(page).first().click();
			await expect(page).toHaveURL(/\/trades\/\d+\?.*sort=netPnl/);
		});
	});
}
