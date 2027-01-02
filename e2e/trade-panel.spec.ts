import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import {
	expect,
	open,
	openCsvImport,
	SEED_PASSWORD,
	SeedUser,
	signIn,
	test,
	tradeLinks,
	tradePanel,
} from "./support";

const CSV = new URL("fixtures/exness-native-values.csv", import.meta.url)
	.pathname;

/** A new user with the four trades of the file, so no other spec reads these notes. */
async function startWithTrades(page: Page) {
	const signUp = await page.request.post("/api/auth/sign-up/email", {
		data: {
			name: "Side panel",
			email: `panel-${randomUUID()}@jottrade.test`,
			password: SEED_PASSWORD,
		},
	});
	expect(signUp.ok()).toBe(true);
	await open(page, "/trades?period=all");
	await expect(
		page.getByRole("heading", { name: "No trades yet" }),
	).toBeVisible();
	const dialog = await openCsvImport(page);
	await dialog.getByRole("checkbox", { name: /I confirm/ }).check();
	await dialog.locator('input[type="file"]').setInputFiles(CSV);
	await dialog.getByRole("button", { name: "Apply import" }).click();
	await expect(dialog).toBeHidden();
	await expect(tradeLinks(page)).toHaveCount(4);
}

test("a note stays after the next trade, the way back and a reload", async ({
	page,
}) => {
	await startWithTrades(page);
	const panel = tradePanel(page);
	const note = panel.getByRole("textbox", { name: "Your note" });
	const arrows = panel.getByRole("navigation", { name: "Trades in this list" });
	const table = page.getByRole("table", { name: "Trades" });
	await expect(panel).toHaveCount(0);

	await tradeLinks(page).first().click();
	await expect(arrows).toContainText("1 of 4");
	await note.fill("Waited for the retest.");
	// Goes on before the pause that saves the note.
	await arrows.getByRole("button", { name: "Next trade" }).click();
	await expect(arrows).toContainText("2 of 4");
	// The text of the import is a line under the note, not a part of it.
	await expect(note).toHaveValue("");
	await expect(panel.getByText(/^From your broker: Ticket /)).toBeVisible();
	await expect(table).toContainText("Waited for the retest.");

	await arrows.getByRole("button", { name: "Previous trade" }).click();
	await expect(note).toHaveValue("Waited for the retest.");
	await panel.getByRole("button", { name: "4 more" }).click();
	// The press ends the edit of the note, so both saves run at the same time.
	await note.fill("Waited for the second retest.");
	await panel.getByRole("button", { name: "Moved stop" }).click();
	await expect(table).toContainText(
		"Moved stop. Waited for the second retest.",
	);
	await panel.getByRole("button", { name: "Chased" }).click();
	await expect(table).toContainText("Chased. Waited for the second retest.");

	await page.reload();
	await expect(arrows).toContainText("1 of 4");
	await expect(note).toHaveValue("Waited for the second retest.");
	await expect(
		panel.getByRole("button", { name: "Chased", pressed: true }),
	).toBeVisible();
	await expect(table).toContainText("Chased. Waited for the second retest.");
});

test("a saved note shows on other pages, and the facts still save after it", async ({
	page,
}) => {
	await startWithTrades(page);
	const panel = tradePanel(page);
	const note = page.getByRole("textbox", { name: "Your note" });
	await tradeLinks(page).first().click();
	await note.fill("Zebra retest.");
	await expect(panel.getByText("Saved", { exact: true })).toBeVisible();

	await panel.getByRole("link", { name: "Open trade" }).click();
	// The panel has a note with the same name until the page opens.
	await expect(panel).toBeHidden();
	await expect(note).toHaveValue("Zebra retest.");
	await note.fill("Zebra retest, second try.");
	await note.blur();
	await expect(page.getByText("Saved", { exact: true })).toBeVisible();
	await page.getByRole("button", { name: "Edit facts" }).click();
	const facts = page.getByRole("form", { name: "Edit facts" });
	await facts.getByRole("button", { name: "Save" }).click();
	await expect(facts).toBeHidden();

	await page.keyboard.press("ControlOrMeta+k");
	const find = page.getByRole("dialog", { name: "Find or ask" });
	await find.getByRole("combobox").fill("zebra");
	await expect(find).toContainText("Zebra retest, second try.");
});

test("an edit on another device gives the same choice as on the trade page", async ({
	page,
	browser,
	context,
	extraHTTPHeaders,
}, testInfo) => {
	await startWithTrades(page);
	const note = (tab: Page) =>
		tradePanel(tab).getByRole("textbox", { name: "Your note" });
	const saved = (tab: Page) =>
		tradePanel(tab).getByText("Saved", { exact: true });
	await tradeLinks(page).first().click();
	await expect(note(page)).toBeVisible();
	const otherContext = await browser.newContext({
		baseURL: testInfo.project.use.baseURL,
		extraHTTPHeaders,
		storageState: await context.storageState(),
	});
	const other = await otherContext.newPage();
	await open(other, page.url());
	await expect(note(other)).toBeVisible();

	await otherContext.setOffline(true);
	await note(other).fill("From the second device.");
	await note(page).fill("From the first device.");
	await expect(saved(page)).toBeVisible();
	await expect(page.getByRole("table", { name: "Trades" })).toContainText(
		"From the first device.",
	);
	await otherContext.setOffline(false);
	await expect(tradePanel(other).getByText(/^Changed elsewhere/)).toBeVisible();
	await tradePanel(other)
		.getByRole("button", { name: "Keep my draft" })
		.click();
	await expect(saved(other)).toBeVisible();
	await other.reload();
	await expect(note(other)).toHaveValue("From the second device.");
	await otherContext.close();
});

// Sam's data has no writer: 55 closed trades, 50 on a page.
test("the keyboard walks the list with the panel, over the end of a page", async ({
	page,
}) => {
	await signIn(page, SeedUser.Sam);
	await open(page, "/trades?period=all&sort=symbol&dir=asc");
	const panel = tradePanel(page);
	const arrows = panel.getByRole("navigation", { name: "Trades in this list" });
	await tradeLinks(page).first().focus();
	await page.keyboard.press("ArrowDown");
	await expect(panel).toHaveCount(0);
	await page.keyboard.press("Enter");
	await expect(arrows).toContainText("2 of 55");
	await page.keyboard.press("ArrowDown");
	await expect(arrows).toContainText("3 of 55");
	await expect(page).toHaveURL(/trade=\d+/);

	await page.keyboard.press("Escape");
	await expect(panel).toHaveCount(0);
	await expect(page).not.toHaveURL(/trade=/);
	await expect(tradeLinks(page).nth(2)).toBeFocused();

	await tradeLinks(page).last().click();
	await expect(arrows).toContainText("50 of 55");
	await arrows.getByRole("button", { name: "Next trade" }).click();
	await expect(arrows).toContainText("51 of 55");
	await expect(page).toHaveURL(/page=2/);
	await expect(tradeLinks(page)).toHaveCount(5);
	await expect(tradeLinks(page).first()).toHaveAttribute(
		"aria-current",
		"true",
	);

	await tradeLinks(page).first().focus();
	await page.keyboard.press("Enter");
	await expect(page).toHaveURL(/\/trades\/\d+\?.*sort=symbol/);
	await page.goBack();
	await expect(arrows).toContainText("51 of 55");
	await panel.getByRole("button", { name: "Close trade" }).click();
	await expect(panel).toHaveCount(0);
});

for (const width of [1024, 1440, 1920]) {
	test(`the list and the trade share a window of ${width}px, without an empty band between them`, async ({
		page,
	}) => {
		await page.setViewportSize({ width, height: 900 });
		await signIn(page, SeedUser.Sam);
		await open(page, "/trades?period=all");
		await tradeLinks(page).nth(1).click();
		const panel = tradePanel(page);
		await expect(panel).toBeVisible();
		const row = page.getByRole("row").filter({
			has: page.locator('[data-trade-link][aria-current="true"]'),
		});
		// The panel slides in, so its place is read again until it stands still.
		await expect(async () => {
			const panelBox = await panel.boundingBox();
			const rowBox = await row.boundingBox();
			const resultBox = await row.getByText(/^[+-]\$/).boundingBox();
			if (!panelBox || !rowBox || !resultBox) throw new Error("Not in view");
			const listEnd = rowBox.x + rowBox.width;
			const gap = panelBox.x - listEnd;
			expect(gap).toBeGreaterThan(8);
			expect(gap).toBeLessThan(24);
			expect(listEnd - (resultBox.x + resultBox.width)).toBeLessThan(40);
			expect(width - (panelBox.x + panelBox.width)).toBeLessThan(40);
		}).toPass();
		await expect(
			panel.getByRole("button", { name: "Mark as reviewed" }),
		).toBeInViewport({ ratio: 1 });
	});
}
