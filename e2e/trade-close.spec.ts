import type { Page } from "@playwright/test";
import {
	expect,
	fillOpened,
	open,
	openTradePage,
	SeedUser,
	signIn,
	test,
	tradeRow,
} from "./support";

const BEFORE_ENTRY = "A trade cannot close before it opened.";

async function deleteTrade(page: Page) {
	await page.getByRole("button", { name: "Delete trade" }).click();
	await page
		.getByRole("alertdialog", { name: "Delete trade?" })
		.getByRole("button", { name: "Delete permanently" })
		.click();
	await expect(page).toHaveURL(/\/trades(\?|$)/);
}

// In New York the clock goes from 02:00 to 03:00 on 8 March 2026, so the trade took 40 minutes.
for (const { zone, symbol, opened, closed, held } of [
	{
		zone: "Asia/Bangkok",
		symbol: "CLOSEBKK",
		opened: "2026-03-08T23:50",
		closed: "2026-03-09T00:10",
		held: "Held 20 min",
	},
	{
		zone: "America/New_York",
		symbol: "CLOSENYC",
		opened: "2026-03-08T01:30",
		closed: "2026-03-08T03:10",
		held: "Held 40 min",
	},
])
	test.describe(`the close of a trade in ${zone}`, () => {
		test.use({ timezoneId: zone });

		test("asks for a time after the entry on create and on edit", async ({
			page,
		}, info) => {
			await signIn(page, SeedUser.Erin);
			await open(page, "/trades?period=all");
			await page.getByRole("button", { name: "Log trade" }).click();
			const form = page.getByRole("dialog", { name: "Log trade" });
			const log = form.getByRole("button", { name: /^Log (trade|anyway)/ });
			const closedAt = form.getByRole("textbox", { name: "Closed" });
			await form.getByRole("textbox", { name: "Symbol" }).fill(symbol);
			await fillOpened(form, closed);
			await form.getByLabel("Entry", { exact: true }).fill("100");
			await form.getByLabel(/^Size,/).fill("2");
			await form.getByText("Closed", { exact: true }).click();
			await form.getByLabel("Exit", { exact: true }).fill("110");
			await log.click();
			await expect(
				form.getByText("Enter the time you closed the trade."),
			).toBeVisible();
			await expect(closedAt).toBeFocused();

			await closedAt.fill(opened);
			await log.click();
			await expect(form.getByText(BEFORE_ENTRY)).toBeVisible();
			await page.screenshot({ path: info.outputPath("log-trade.png") });
			await expect(form.getByLabel("Exit", { exact: true })).toHaveValue("110");
			await expect(closedAt).toHaveValue(opened);

			await form.getByLabel("Opened", { exact: true }).fill(opened);
			await expect(form.getByText(BEFORE_ENTRY)).toBeHidden();
			await closedAt.fill(closed);
			await log.click();
			await expect(form).toBeHidden();

			await openTradePage(page, tradeRow(page, symbol));
			await expect(
				page.getByRole("region", { name: "The trade" }),
			).toContainText(held);
			await page.getByRole("button", { name: "Edit facts" }).click();
			const exitDate = page.getByLabel(/^Exit date/);
			const saved = await exitDate.inputValue();
			await exitDate.fill("2026-03-01T10:00");
			await page.getByRole("button", { name: "Save changes" }).click();
			await expect(page.getByText(BEFORE_ENTRY)).toBeVisible();
			await page.screenshot({ path: info.outputPath("edit-facts.png") });
			await expect(exitDate).toHaveValue("2026-03-01T10:00");
			await exitDate.fill(saved);
			await page.getByLabel("Fees").fill("1");
			await page.getByRole("button", { name: "Save changes" }).click();
			await expect(page.getByRole("region", { name: "Result" })).toContainText(
				"+$19.00",
			);
			await deleteTrade(page);
		});
	});
