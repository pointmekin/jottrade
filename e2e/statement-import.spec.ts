import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { statementPages } from "../src/test/statement-fixture";
import { buildPdf } from "../src/test/statement-pdf";
import { expect, open, openImport, SEED_PASSWORD, test } from "./support";

const STATEMENT = {
	name: "statement_12345678.pdf",
	mimeType: "application/pdf",
	buffer: buildPdf(statementPages()),
};
const NEW_RECORDS = "Import 5 records";

async function startEmpty(page: Page) {
	const response = await page.request.post("/api/auth/sign-up/email", {
		data: {
			name: "Statement",
			email: `statement-${randomUUID()}@jottrade.test`,
			password: SEED_PASSWORD,
		},
	});
	expect(response.ok()).toBe(true);
	await open(page, "/trades?period=all");
	await expect(
		page.getByRole("heading", { name: "No trades yet" }),
	).toBeVisible();
}

async function choose(page: Page, file: typeof STATEMENT) {
	await openImport(page);
	const dialog = page.getByRole("dialog", { name: "Import from Exness" });
	await dialog.getByLabel("Statement PDF").setInputFiles(file);
	return dialog;
}

test("one statement brings the trades and the deposits, and one undo removes them", async ({
	page,
}) => {
	await startEmpty(page);
	const dialog = await choose(page, STATEMENT);
	await expect(dialog.getByText("The balances match.")).toBeVisible();
	await expect(dialog.getByText("$2,196.97")).toHaveCount(2);
	await dialog.getByRole("button", { name: NEW_RECORDS }).click();
	await expect(dialog).toBeHidden();
	await expect(page.getByText(/^2 trades, 2 closed$/)).toBeVisible();

	const again = await choose(page, STATEMENT);
	await again.getByRole("button", { name: "Nothing new, close" }).click();
	await expect(again).toBeHidden();

	await page.getByRole("link", { name: "Deposits and adjustments" }).click();
	await expect(page.getByText("$1,000.00").first()).toBeVisible();

	await open(page, "/settings/data");
	const history = page.getByRole("region", { name: "Your data" });
	await history
		.getByRole("listitem")
		.filter({ hasText: STATEMENT.name })
		.filter({ hasText: /Applied, / })
		.getByRole("button", { name: "Details and undo" })
		.click();
	await history
		.getByRole("button", { name: "Preview selected batch undo" })
		.click();
	await history
		.getByRole("button", { name: "Undo eligible records in this batch" })
		.click();
	await expect(page.getByText(/· undone$/)).toBeVisible();
	await open(page, "/trades?period=all");
	await expect(
		page.getByRole("heading", { name: "No trades yet" }),
	).toBeVisible();
});

test("a phone shows the steps, and says why another file does not work", async ({
	page,
}) => {
	await page.setViewportSize({ width: 375, height: 812 });
	await startEmpty(page);
	const dialog = await choose(page, {
		...STATEMENT,
		buffer: buildPdf([[{ text: "Invoice", x: 20, y: 500 }]]),
	});
	await expect(dialog.getByRole("alert")).toContainText(
		"This PDF is not an Exness account statement.",
	);
	await dialog.getByRole("button", { name: /Press Statements/ }).click();
	await expect(
		dialog.getByRole("img", { name: "Press Statements" }),
	).toBeVisible();
	const width = await dialog.evaluate(
		(element) => element.scrollWidth - element.clientWidth,
	);
	expect(width).toBe(0);
});
