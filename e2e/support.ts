import {
	test as base,
	expect,
	type Locator,
	type Page,
} from "@playwright/test";

let clients = 0;

// Better Auth limits sign-in per client IP (x-forwarded-for) in production.
// Each test acts as its own client, so parallel tests do not share one limit.
export const test = base.extend({
	extraHTTPHeaders: async ({ extraHTTPHeaders }, use, testInfo) => {
		clients += 1;
		const ip = `10.${testInfo.workerIndex % 256}.${Math.floor(clients / 250)}.${(clients % 250) + 1}`;
		await use({ ...extraHTTPHeaders, "x-forwarded-for": ip });
	},
});

export { expect };

// Seed users from scripts/db/seed-accounts.ts. Specs run in parallel and in
// any order. A spec reads only seed data that no spec writes, or rows that it
// writes itself: trades.spec.ts and import.spec.ts both write to Erin, with
// different symbols.
export const SeedUser = {
	Alice: "alice@jottrade.test",
	Bob: "bob@jottrade.test",
	Erin: "erin@jottrade.test",
	Nora: "nora@jottrade.test",
	Sam: "sam@jottrade.test",
} as const;

export type SeedUser = (typeof SeedUser)[keyof typeof SeedUser];

export const SEED_PASSWORD = "jottrade-dev-password";

export async function signIn(page: Page, email: SeedUser) {
	const response = await page.request.post("/api/auth/sign-in/email", {
		data: { email, password: SEED_PASSWORD },
	});
	expect(response.ok(), `sign in as ${email}`).toBe(true);
}

export async function open(page: Page, path: string) {
	await page.goto(path, { waitUntil: "domcontentloaded" });
}

/** Fills the open time in "Log trade". The panel shows only the time until another day is chosen. */
export async function fillOpened(form: Locator, value: string) {
	await form.getByRole("button", { name: "Choose another day" }).click();
	await form.getByLabel("Opened", { exact: true }).fill(value);
}

/** Opens, if closed, the fills, the original risk plan, the similar trades and the screenshots of a trade page. */
export async function openTradeDetails(page: Page) {
	const line = page.getByRole("button", { name: /^Fills, original risk plan/ });
	if ((await line.getAttribute("aria-expanded")) === "false")
		await line.click();
	await expect(line).toHaveAttribute("aria-expanded", "true");
}

/** The trades of the list, from the top. A day heading can hold a link too. */
export const tradeLinks = (page: Page) => page.locator("[data-trade-link]");

/** The row of a trade by its symbol. */
export const tradeRow = (page: Page, symbol: string) =>
	page
		.getByRole("table", { name: "Trades" })
		.getByRole("row", { name: new RegExp(symbol) });

/** The trade next to the list, in a window of 1024px or more. */
export const tradePanel = (page: Page) =>
	page.getByRole("complementary", { name: "Trade", exact: true });

/** Opens the page of a trade in the list. A wide window shows it next to the list first. */
export async function openTradePage(page: Page, link: Locator) {
	await link.click();
	if ((page.viewportSize()?.width ?? 0) >= 1024)
		await tradePanel(page).getByRole("link", { name: "Open trade" }).click();
	await expect(page).toHaveURL(/\/trades\/\d+/);
}

export async function openImport(page: Page) {
	await page.getByRole("button", { name: "Import and export" }).click();
	await page.getByRole("menuitem", { name: "Import CSV" }).click();
}

/** The total of the Trades list: "3 trades, 1 closed" and "+$15.80". */
export async function expectListTotal(
	page: Page,
	closed: number,
	result?: string,
) {
	await expect(
		page.getByText(new RegExp(`^\\d+ trades?, ${closed} closed$`)),
	).toBeVisible();
	if (result) await expect(listResult(page)).toContainText(result);
}

export const listResult = (page: Page) =>
	page.locator("p", { hasText: "Result of the closed trades" });

/** Home: the result of the scope and the number of closed trades behind it. */
export async function expectHomeResult(page: Page, closed: number) {
	const result = page.getByRole("region", { name: "Result", exact: true });
	const average = result.getByRole("button", { name: /^Average trade/ });
	await average.hover();
	await expect(page.getByRole("tooltip")).toContainText(
		`over ${closed} closed trade${closed === 1 ? "" : "s"}.`,
	);
	await page.mouse.move(0, 0);
	const figure = result.getByText(/^[+-]\$[\d,.]+$/).first();
	return money((await figure.textContent()) ?? "");
}

/** "+$1,234.50" → 1234.5 */
export function money(text: string): number {
	const value = Number(text.replaceAll(/[^0-9.-]/g, ""));
	if (Number.isNaN(value)) throw new Error(`Not a money value: ${text}`);
	return value;
}
