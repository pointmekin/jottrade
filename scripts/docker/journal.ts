// A person with a phone, for scripts/docker/check.ts. This file imports only
// Playwright, because the check of an update runs the copy of the older version.
// Node runs it without a build, so use only types that Node can remove (no enum).
//
//   journal.ts save <address> <host:port>   makes an account, logs trades and reads the results
//   journal.ts read <address> <host:port>   signs in and reads the results
//
// The browser opens <address>, and the connection goes to <host:port>. It prints the results as JSON.
import assert from "node:assert/strict";
import { chromium, devices, type Page } from "@playwright/test";

const PERSON = {
	name: "Check Person",
	email: "person@example.com",
	password: "invented-check-password",
};
// The results have cents, and one of them needs rounding.
const TRADES = [
	{
		symbol: "CHECKA",
		side: "Long",
		size: "3",
		entry: "100.13",
		exit: "110.57",
	},
	{ symbol: "CHECKB", side: "Long", size: "7", entry: "50.5", exit: "48.27" },
	{
		symbol: "CHECKC",
		side: "Short",
		size: "11",
		entry: "20.005",
		exit: "19.333",
	},
];

async function signUp(page: Page) {
	await page.goto("/sign-up");
	await page.getByLabel("Name").fill(PERSON.name);
	await page.getByLabel("Email").fill(PERSON.email);
	await page.getByLabel("Password").fill(PERSON.password);
	await page.getByRole("button", { name: "Create account" }).click();
	await page.waitForURL(/\/home/);
}

async function signIn(page: Page) {
	await page.goto("/sign-in");
	await page.getByLabel("Email").fill(PERSON.email);
	await page.getByLabel("Password").fill(PERSON.password);
	await page.getByRole("button", { name: "Sign in", exact: true }).click();
	await page.waitForURL(/\/home/);
}

async function logTrade(page: Page, trade: (typeof TRADES)[number]) {
	await page.goto("/trades?period=all");
	await page.getByRole("button", { name: "Log trade" }).click();
	const form = page.getByRole("dialog", { name: "Log trade" });
	await form.getByRole("textbox", { name: "Symbol" }).fill(trade.symbol);
	await form.getByText(trade.side, { exact: true }).click();
	await form.getByRole("button", { name: "Choose another day" }).click();
	await form.getByLabel("Opened", { exact: true }).fill("2026-09-01T08:00");
	await form.getByLabel("Entry", { exact: true }).fill(trade.entry);
	await form.getByLabel(/^Size,/).fill(trade.size);
	await form.getByText("Closed", { exact: true }).click();
	await form.getByLabel("Exit", { exact: true }).fill(trade.exit);
	await form.getByRole("textbox", { name: "Closed" }).fill("2026-09-01T12:00");
	await form.getByRole("button", { name: /^Log (trade|anyway)/ }).click();
	await form.waitFor({ state: "hidden" });
}

const amounts = (text: string) => text.match(/[+-]\$[\d,.]+/g) ?? [];

/** The result of each trade, the total of the list and the result on Home. */
async function readResults(page: Page) {
	await page.goto("/trades?period=all");
	const results: Record<string, string> = {};
	for (const { symbol } of TRADES) {
		const row = page.getByRole("row", { name: new RegExp(symbol) });
		results[symbol] = amounts(await row.innerText()).join(" ");
	}
	const total = page.locator("p", { hasText: "Result of the closed trades" });
	results.list = amounts(await total.innerText()).join(" ");
	await page.goto("/home?period=all");
	const home = page.getByRole("region", { name: "Result", exact: true });
	const figure = home.getByText(/^[+-]\$[\d,.]+$/).first();
	results.home = await figure.innerText();
	for (const [name, value] of Object.entries(results))
		assert.match(value, /\d\.\d\d$/, `${name} has no result`);
	return results;
}

const [action, address, target] = process.argv.slice(2);
const { hostname } = new URL(address);
const browser = await chromium.launch({
	channel: "chromium",
	args: [`--host-resolver-rules=MAP ${hostname} ${target}`],
});
try {
	const page = await browser.newPage({
		...devices["Pixel 7"],
		// The certificate of the proxy is not from a public authority in this check.
		ignoreHTTPSErrors: true,
		baseURL: address,
		timezoneId: "UTC",
		locale: "en-US",
	});
	const missing: string[] = [];
	page.on("response", (response) => {
		if (response.status() === 404) missing.push(response.url());
	});
	if (action === "save") {
		await signUp(page);
		for (const trade of TRADES) await logTrade(page, trade);
	} else {
		await signIn(page);
	}
	const results = await readResults(page);
	assert.deepEqual(missing, []);
	console.log(JSON.stringify(results));
} finally {
	await browser.close();
}
