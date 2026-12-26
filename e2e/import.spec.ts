import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import {
	expect,
	open,
	openImport,
	openTradePage,
	SEED_PASSWORD,
	SeedUser,
	signIn,
	test,
	tradeRow,
} from "./support";

const CSV = new URL("fixtures/exness-trades.csv", import.meta.url).pathname;
const PARTIAL_CLOSE_CSV = new URL(
	"fixtures/exness-partial-close.csv",
	import.meta.url,
).pathname;

async function previewImport(page: Page, file = CSV) {
	await openImport(page);
	const dialog = page.getByRole("dialog", { name: "Import journal data" });
	await dialog.getByRole("checkbox", { name: /I confirm/ }).check();
	await dialog.locator('input[type="file"]').setInputFiles(file);
	return dialog;
}

async function previewUndo(page: Page) {
	await open(page, "/trades");
	await openImport(page);
	await page.getByRole("link", { name: "Import history and undo" }).click();
	const history = page.getByRole("region", { name: "Your data" });
	await history
		.getByRole("listitem")
		.filter({ hasText: "exness-partial-close.csv" })
		.getByRole("button", { name: "Details and undo" })
		.click();
	await history
		.getByRole("button", { name: "Preview selected batch undo" })
		.click();
	return history;
}

test("a reimport of the same CSV adds no duplicate trades", async ({
	page,
}) => {
	await signIn(page, SeedUser.Erin);
	await open(page, "/trades?period=all");
	const eurusd = tradeRow(page, "EURUSD");
	const gbpusd = tradeRow(page, "GBPUSD");

	const first = await previewImport(page);
	await expect(first.getByText("2 source records · 2 insert")).toBeVisible();
	await first.getByRole("button", { name: "Apply import" }).click();
	await expect(first).toBeHidden();
	await page.reload();
	await expect(eurusd).toHaveCount(1);
	await expect(gbpusd).toHaveCount(1);

	const second = await previewImport(page);
	await expect(
		second.getByText("2 source records · 2 duplicate"),
	).toBeVisible();
	await expect(second.getByText(/Account change: \$0\.00 USD/)).toBeVisible();
	await second.getByRole("button", { name: "Apply import" }).click();
	await expect(second).toBeHidden();
	await page.reload();
	await expect(eurusd).toHaveCount(1);
	await expect(gbpusd).toHaveCount(1);

	await page.setViewportSize({ width: 1280, height: 900 });
	await page.getByRole("button", { name: "Columns, order and export" }).click();
	await page.getByRole("menuitemcheckbox", { name: "More columns" }).click();
	await expect(eurusd.getByText("1.1000 USD", { exact: true })).toBeVisible();
	await expect(eurusd.getByText("1.1050 USD", { exact: true })).toBeVisible();
	await expect(
		page.getByRole("columnheader", { name: "Entry", exact: true }),
	).toBeVisible();
	await page.setViewportSize({ width: 375, height: 812 });
	await openTradePage(page, gbpusd);
	const trade = page.getByRole("region", { name: "The trade" });
	await expect(trade.getByText("1.3000 USD", { exact: true })).toBeVisible();
	await expect(trade.getByText("1.2950 USD", { exact: true })).toBeVisible();
});

test("the drop zone opens the file picker before the confirmation", async ({
	page,
}) => {
	await signIn(page, SeedUser.Erin);
	await open(page, "/trades");
	await openImport(page);
	const dialog = page.getByRole("dialog", { name: "Import journal data" });
	const picker = page.waitForEvent("filechooser");
	await dialog.getByText("Drop one CSV or click to choose").click();
	await (await picker).setFiles(CSV);
	await expect(dialog.getByRole("status")).toContainText(
		"exness-trades.csv is selected.",
	);
	await dialog.getByRole("checkbox", { name: /I confirm/ }).check();
	await expect(dialog.getByText(/^2 source records/)).toBeVisible();
});

test("a CSV from another broker gets specific guidance", async ({ page }) => {
	await signIn(page, SeedUser.Erin);
	await open(page, "/trades");
	await openImport(page);
	const dialog = page.getByRole("dialog", { name: "Import journal data" });
	await dialog.getByRole("checkbox", { name: /I confirm/ }).check();
	await dialog.locator('input[type="file"]').setInputFiles({
		name: "other-broker.csv",
		mimeType: "text/csv",
		buffer: Buffer.from("Date,Instrument,Side\n2026-09-01,EURUSD,Long\n"),
	});
	await expect(dialog.getByRole("alert")).toHaveText(
		"This file is not an Exness trade history CSV. Download the trade CSV from Exness History of orders. For an adjustment file, use the Adjustment CSV tab. Nothing was imported.",
	);
});

test("a partial close groups into one position only after the user confirms", async ({
	page,
}) => {
	// The import, two undo previews in Settings and an ungroup take longer than one default test.
	test.slow();
	await signIn(page, SeedUser.Erin);
	await open(page, "/trades?period=all");
	const audusd = tradeRow(page, "AUDUSD");

	const preview = await previewImport(page, PARTIAL_CLOSE_CSV);
	await expect(preview.getByText("2 source records · 2 insert")).toBeVisible();
	await preview.getByRole("button", { name: "Apply import" }).click();
	await expect(preview).toBeHidden();
	await page.reload();
	await expect(audusd).toHaveCount(2);

	await page.getByRole("button", { name: "Review groups" }).click();
	const groups = page.getByRole("dialog", { name: "Possible partial closes" });
	await expect(groups.getByText("Position total +$7.90")).toBeVisible();
	await groups.getByRole("button", { name: "Group", exact: true }).click();
	await expect(groups).toBeHidden();
	await expect(audusd).toHaveCount(1);

	const blocked = await previewUndo(page);
	await expect(
		blocked.getByText("Trade is grouped into a position. Ungroup it first."),
	).toHaveCount(2);

	await open(page, "/trades?period=all&symbol=AUDUSD");
	await openTradePage(page, audusd);
	await expect(page.getByText("Grouped from 2 broker rows")).toBeVisible();
	await page.getByRole("button", { name: "Ungroup" }).click();
	await page
		.getByRole("alertdialog")
		.getByRole("button", { name: "Ungroup" })
		.click();
	await expect(page).toHaveURL(/\/trades\?.*period=all/);
	await expect(page).toHaveURL(/symbol=AUDUSD/);
	await expect(audusd).toHaveCount(2);

	const eligible = await previewUndo(page);
	await expect(eligible.getByText("Eligible to undo")).toHaveCount(2);
	await eligible
		.getByRole("button", { name: "Undo eligible records in this batch" })
		.click();
	await expect(eligible.getByText(/· undone$/)).toBeVisible();
	await open(page, "/trades?period=all");
	await expect(page.getByRole("table", { name: "Trades" })).toBeVisible();
	await expect(audusd).toHaveCount(0);
});

test("an adjustment is imported, found under its account and undone", async ({
	page,
}) => {
	const signUp = await page.request.post("/api/auth/sign-up/email", {
		data: {
			name: "Adjustment import",
			email: `adjustment-${randomUUID()}@jottrade.test`,
			password: SEED_PASSWORD,
		},
	});
	expect(signUp.ok()).toBe(true);
	await open(page, "/trades");
	await openImport(page);
	const dialog = page.getByRole("dialog", { name: "Import journal data" });
	await dialog.getByRole("tab", { name: "Adjustment CSV" }).click();
	await dialog.getByRole("checkbox", { name: /I confirm/ }).check();
	await dialog.locator('input[type="file"]').setInputFiles({
		name: "adjustments.csv",
		mimeType: "text/csv",
		buffer: Buffer.from(
			'Symbol,Type,Lots,Position ID,Ex-date,Adjustment day,Adjustment date,Dividend rate,Adjustment\n"XAU/USD","Buy","0.01","2268622980","12 Sep 2026","14 Sep 2026","14 Sep 2026 21:00:00 UTC","4.50","-4.50 USD"\n',
		),
	});
	await dialog.getByRole("button", { name: "Apply import" }).click();
	await expect(dialog).toBeHidden();
	await page.getByRole("button", { name: "See or undo" }).click();
	await expect(page).toHaveURL(/\/settings\/data\?batch=/);
	const batchUrl = page.url();

	const adjustments = page.getByRole("region", { name: "Account adjustments" });
	await open(page, "/journal?view=adjustments");
	await expect(page).toHaveURL(/\/settings\/accounts\?entries=adjustments$/);
	await expect(adjustments).toContainText("-$4.50");

	await open(page, batchUrl);
	await page
		.getByRole("button", { name: "Preview selected batch undo" })
		.click();
	await expect(page.getByText("Eligible to undo")).toBeVisible();
	await page
		.getByRole("button", { name: "Undo eligible records in this batch" })
		.click();
	await expect(page.getByText(/· undone$/)).toBeVisible();
	await open(page, "/settings/accounts?entries=adjustments");
	await expect(adjustments).toContainText("No adjustments recorded.");
});

test("native Exness decimals and blank breakeven profit import and reimport", async ({
	page,
}) => {
	const signUp = await page.request.post("/api/auth/sign-up/email", {
		data: {
			name: "Native Exness import",
			email: `exness-${randomUUID()}@jottrade.test`,
			password: SEED_PASSWORD,
		},
	});
	expect(signUp.ok()).toBe(true);
	await open(page, "/trades?period=all");
	const file = new URL("fixtures/exness-native-values.csv", import.meta.url)
		.pathname;
	const first = await previewImport(page, file);
	await expect(first.getByText("4 source records · 4 insert")).toBeVisible();
	await expect(
		first.getByText(/Source realized net: \$85\.60 USD/),
	).toBeVisible();
	await first.getByRole("button", { name: "Apply import" }).click();
	await expect(first).toBeHidden();
	const second = await previewImport(page, file);
	await expect(
		second.getByText("4 source records · 4 duplicate"),
	).toBeVisible();
	await expect(second.getByText(/Account change: \$0\.00 USD/)).toBeVisible();
});
