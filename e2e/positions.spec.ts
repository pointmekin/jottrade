import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import {
	expect,
	expectHomeResult,
	fillOpened,
	open,
	openTradeDetails,
	openTradePage,
	SEED_PASSWORD,
	test,
	tradeRow,
} from "./support";

async function logTrade(
	page: Page,
	symbol: string,
	side: "Long" | "Short",
	price: string,
) {
	await open(page, "/trades?period=all");
	await page.getByRole("button", { name: "Log trade" }).click();
	const form = page.getByRole("dialog", { name: "Log trade" });
	await form.getByRole("textbox", { name: "Symbol" }).fill(symbol);
	await form.getByText(side, { exact: true }).click();
	await fillOpened(form, "2026-09-01T08:00");
	await form.getByLabel("Entry", { exact: true }).fill(price);
	await form.getByLabel(/^Size,/).fill("1");
	await form.getByRole("button", { name: /^Log (trade|anyway)/ }).click();
	await expect(form).toBeHidden();
	await openTradePage(page, tradeRow(page, symbol));
	await expect(page.getByRole("heading", { name: symbol })).toBeVisible();
	await openTradeDetails(page);
}

async function addFill(
	page: Page,
	action: "Add entry" | "Close part",
	fill: { time: string; quantity: string; price: string },
) {
	await page.getByRole("button", { name: action }).click();
	const form = page.getByRole("dialog", { name: action });
	await form.getByLabel("Time").fill(fill.time);
	await form.getByLabel(/^Quantity/).fill(fill.quantity);
	await form.getByLabel("Price").fill(fill.price);
	await form.getByRole("button", { name: "Save fill" }).click();
	return form;
}

async function expectTotals(page: Page, open: string, realized: string) {
	const totals = page.getByLabel("Position totals");
	await expect(totals.getByRole("definition").nth(2)).toHaveText(open);
	await expect(totals.getByRole("definition").nth(7)).toHaveText(realized);
}

test("partial fills keep the open quantity and realized P&L, and the dashboard counts one closed trade", async ({
	page,
}) => {
	test.slow();
	// A new user, so the dashboard reads only the trades of this spec.
	const email = `positions-${randomUUID()}@jottrade.test`;
	const signUp = await page.request.post("/api/auth/sign-up/email", {
		data: { name: "Positions", email, password: SEED_PASSWORD },
	});
	expect(signUp.ok(), `sign up ${email}`).toBe(true);

	await logTrade(page, "EURUSD", "Long", "1.1");
	await expect(page.getByRole("region", { name: "Fills" })).toBeVisible();
	await expectTotals(page, "1.0 lots", "+$0.00");

	let form = await addFill(page, "Add entry", {
		time: "2026-09-01T09:00",
		quantity: "1",
		price: "1.095",
	});
	await expect(form).toBeHidden();
	await expectTotals(page, "2.0 lots", "+$0.00");

	form = await addFill(page, "Close part", {
		time: "2026-09-01T10:00",
		quantity: "2.5",
		price: "1.105",
	});
	await expect(form.getByRole("alert")).toHaveText(
		"This exit closes more than was open. You can close up to 2.",
	);
	await form.getByRole("button", { name: "Cancel" }).click();
	await expectTotals(page, "2.0 lots", "+$0.00");

	form = await addFill(page, "Close part", {
		time: "2026-09-01T10:00",
		quantity: "0.5",
		price: "1.105",
	});
	await expect(form).toBeHidden();
	await expectTotals(page, "1.5 lots", "+$375.00");
	const facts = page.getByLabel("Trade facts");
	await expect(facts).toContainText("1.5 of 2.0 lots open");
	await expect(facts).toContainText("+$375.00");

	await open(page, "/trades?period=all");
	await expect(tradeRow(page, "EURUSD")).toContainText(
		"Partly closed, 1.5 of 2.0 open",
	);
	await openTradePage(page, tradeRow(page, "EURUSD"));
	await openTradeDetails(page);

	form = await addFill(page, "Close part", {
		time: "2026-09-01T11:00",
		quantity: "1.5",
		price: "1.1",
	});
	await expect(form).toBeHidden();
	await expectTotals(page, "0.0 lots", "+$750.00");

	await logTrade(page, "GBPUSD", "Short", "1.3");
	form = await addFill(page, "Close part", {
		time: "2026-09-01T10:00",
		quantity: "0.5",
		price: "1.295",
	});
	await expect(form).toBeHidden();
	await expectTotals(page, "0.5 lots", "+$250.00");

	await open(page, "/home?period=all");
	// The partial exit of the open trade is a result, but not a closed trade.
	expect(await expectHomeResult(page, 1)).toBeCloseTo(1000, 2);
	await expect(
		page.getByRole("list", { name: "Open positions" }).getByRole("listitem"),
	).toHaveCount(1);
});
