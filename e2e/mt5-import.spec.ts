import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import {
	excelReport,
	FIRST_POSITIONS,
	htmlReport,
	NEXT_POSITIONS,
	reportRows,
} from "../src/test/mt5-fixture";
import { DOTS, recordAmounts, setHidden, settle } from "./hidden-amounts";
import {
	expect,
	open,
	openCsvImport,
	openTradePage,
	SEED_PASSWORD,
	test,
	tradeRow,
} from "./support";

async function signUp(page: Page) {
	const response = await page.request.post("/api/auth/sign-up/email", {
		data: {
			name: "Report Reader",
			email: `report-${randomUUID()}@jottrade.test`,
			password: SEED_PASSWORD,
		},
	});
	expect(response.ok(), "sign up").toBe(true);
}

async function chooseReport(page: Page, name: string, bytes: Uint8Array) {
	const dialog = await openCsvImport(page);
	await dialog.getByRole("checkbox", { name: /I confirm/ }).check();
	await dialog.locator('input[type="file"]').setInputFiles({
		name,
		mimeType: "application/octet-stream",
		buffer: Buffer.from(bytes),
	});
	await expect(
		dialog.getByRole("form", { name: "MetaTrader 5 report" }),
	).toBeVisible();
	return dialog;
}
const zoneOf = (dialog: ReturnType<Page["getByRole"]>) =>
	dialog.getByLabel(/Time zone of the broker's server/);

test("a MetaTrader 5 report imports, and the next one closes the open positions", async ({
	page,
}) => {
	// Three imports and an undo take longer than one default test.
	test.slow();
	await signUp(page);
	await open(page, "/trades?period=all");
	const first = await chooseReport(
		page,
		"first.xlsx",
		excelReport(reportRows(FIRST_POSITIONS)),
	);
	await expect(
		first.getByText(/is a MetaTrader 5 report from Invented-Server/),
	).toBeVisible();
	const check = first.getByRole("button", { name: "Check the trades" });
	await expect(check).toBeDisabled();
	await zoneOf(first).selectOption("Europe/Athens");
	await check.click();
	await expect(
		first.getByText(
			"The positions add up to the deals in the report, +$18.75 after fees. This includes what the open positions cost until now.",
		),
	).toBeVisible();
	await expect(first.getByText("5 source records · 5 insert")).toBeVisible();
	await first.getByRole("button", { name: "Apply import" }).click();
	await expect(first).toBeHidden();
	await expect(tradeRow(page, "GBPUSD")).toHaveCount(2);
	await expect(tradeRow(page, "XAUUSD")).toHaveCount(1);
	await expect(tradeRow(page, "XAUUSD")).toContainText(
		"Partly closed, 0.03 of 0.04 open",
	);
	await expect(page.getByText(/possible partial close/)).toHaveCount(0);
	await openTradePage(page, tradeRow(page, "XAUUSD"));
	await expect(
		page.getByText("0.03 of 0.04 lots open", { exact: true }),
	).toBeVisible();

	// The HTML file of the same account knows the time zone from the Excel file.
	await open(page, "/trades?period=all");
	const second = await chooseReport(
		page,
		"second.html",
		htmlReport(reportRows(NEXT_POSITIONS)),
	);
	await expect(zoneOf(second)).toHaveValue("Europe/Athens");
	await second.getByRole("button", { name: "Check the trades" }).click();
	await expect(second.getByText(/3 duplicate/)).toBeVisible();
	await expect(second.getByText(/2 correct/)).toBeVisible();
	await second.getByRole("button", { name: "Apply import" }).click();
	await expect(second).toBeHidden();
	await expect(tradeRow(page, "XAUUSD")).toContainText("+$71.05");

	await open(page, "/settings/data");
	await page
		.getByRole("listitem")
		.filter({ hasText: "second.html" })
		.getByRole("button", { name: "Details and undo" })
		.click();
	await page
		.getByRole("button", { name: "Preview selected batch undo" })
		.click();
	await page
		.getByRole("button", { name: "Undo eligible records in this batch" })
		.click();
	await expect(page.getByText(/second\.html · trades · undone/)).toBeVisible();
	await open(page, "/trades?period=all");
	await expect(tradeRow(page, "XAUUSD")).toHaveCount(1);
	await expect(tradeRow(page, "XAUUSD")).not.toContainText("+$71.05");
	await expect(tradeRow(page, "USDJPY")).toHaveCount(1);
});

test.describe("on a phone", () => {
	test.use({ viewport: { width: 390, height: 844 } });
	test("the step of the report fits, and hides the amounts", async ({
		page,
	}) => {
		await signUp(page);
		await recordAmounts(page);
		await open(page, "/trades");
		await settle(page);
		await setHidden(page, true);
		await page.reload();
		const dialog = await chooseReport(page, "phone.xlsx", excelReport());
		await zoneOf(dialog).selectOption("UTC");
		await expect(
			dialog.getByText(`+${DOTS}`, { exact: true }).first(),
		).toBeVisible();
		await expect(dialog.getByText(/49\.30/)).toHaveCount(0);
		const extraWidth = await dialog.evaluate(
			(element) => element.scrollWidth - element.clientWidth,
		);
		expect(extraWidth).toBe(0);
	});
});
