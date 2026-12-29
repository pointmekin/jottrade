import type { Page } from "@playwright/test";
import {
	expect,
	open,
	openTradePage,
	SeedUser,
	signIn,
	test,
	tradeRow,
} from "./support";

const exact = { exact: true };

async function openForm(page: Page) {
	await open(page, "/trades");
	await page.getByRole("button", { name: "Log trade" }).click();
	return page.getByRole("dialog", { name: "Log trade" });
}

async function expectNoOverflow(page: Page) {
	const overflow = await page.evaluate(
		() =>
			document.documentElement.scrollWidth -
			document.documentElement.clientWidth,
	);
	expect(overflow).toBe(0);
}

for (const { width, symbol } of [
	{ width: 1440, symbol: "KEEPA" },
	{ width: 390, symbol: "KEEPB" },
])
	test(`keeps the contract of a symbol, and a change leaves the trade alone at ${width}px`, async ({
		page,
	}, info) => {
		await page.setViewportSize({ width, height: 812 });
		await signIn(page, SeedUser.Erin);
		let form = await openForm(page);
		await form.getByLabel("Symbol", exact).fill(symbol);
		await form.getByLabel("Market", exact).selectOption("CFD");
		await form.getByLabel("Value of one point", exact).fill("10");
		await form.getByLabel("Quote currency", exact).fill("USD");
		await form.getByLabel("Smallest price step", exact).fill("0.5");
		await page.screenshot({ path: info.outputPath("offer.png") });
		await form
			.getByRole("button", { name: `Use this for your next ${symbol} trades` })
			.click();
		await expect(form.getByText("Your saved symbol", exact)).toBeVisible();

		form = await openForm(page);
		await form.getByRole("button", { name: "Discard draft" }).click();
		await form.getByRole("button", { name: "Discard", exact: true }).click();
		await form.getByLabel("Symbol", exact).fill(symbol);
		await expect(form.getByText("Your saved symbol", exact)).toBeVisible();
		await form.getByLabel("Entry", exact).fill("100.2");
		await form.getByLabel("Size, lots", exact).fill("2");
		await form.getByLabel("Stop", exact).fill("90.2");
		await expect(form).toContainText(
			`${symbol} moves in steps of 0.5. Check the entry and the stop.`,
		);
		await page.screenshot({ path: info.outputPath("known.png") });
		await expectNoOverflow(page);
		await form.getByRole("button", { name: /^Log (trade|anyway)/ }).click();
		await expect(form).toBeHidden();

		await open(page, "/settings/symbols");
		await page.getByRole("button", { name: `Change ${symbol}` }).click();
		const edit = page.getByRole("form", { name: `Change ${symbol}` });
		await edit.getByLabel("Value of one point", exact).fill("1");
		await page.screenshot({ path: info.outputPath("settings.png") });
		await expectNoOverflow(page);
		await edit.getByRole("button", { name: "Save symbol" }).click();
		await expect(edit).toBeHidden();
		await page.getByRole("button", { name: `Remove ${symbol}` }).click();
		await page.getByRole("button", { name: "Remove symbol" }).click();
		await expect(
			page.getByRole("button", { name: `Remove ${symbol}` }),
		).toBeHidden();

		await open(page, "/trades");
		await openTradePage(page, tradeRow(page, symbol));
		await expect(page.getByText("2.0 lots").first()).toBeVisible();
		// 10 points of 10 dollars for 2 lots.
		await expect(
			page.getByRole("region", { name: "Stop and target at entry" }),
		).toContainText("$200.00");

		form = await openForm(page);
		await form.getByLabel("Symbol", exact).fill(symbol);
		await expect(
			form.getByText("JotTrade does not know this symbol"),
		).toBeVisible();
	});
