import {
	expect,
	open,
	openTradePage,
	SeedUser,
	signIn,
	test,
	tradeRow,
} from "./support";

const POINT = "Value of one point";
const CASES = [
	{ width: 1440, symbol: "ESZ26", point: "50", profit: "1,800", risk: "1,000" },
	{ width: 390, symbol: "MNQZ26", point: "2", profit: "72", risk: "40" },
];

for (const { width, symbol, point, profit, risk } of CASES)
	test(`logs a future and corrects its point value at ${width}px`, async ({
		page,
	}, info) => {
		await page.setViewportSize({ width, height: 812 });
		await signIn(page, SeedUser.Erin);
		await open(page, "/trades");
		await page.getByRole("button", { name: "Log trade" }).click();
		const form = page.getByRole("dialog", { name: "Log trade" });
		await form.getByLabel("Symbol", { exact: true }).pressSequentially(symbol);
		const pointInput = form.getByLabel(POINT, { exact: true });
		// The contract is known, so its fields are behind one line.
		await form.getByText("From the built-in list").click();
		await expect(pointInput).toHaveValue(point);
		await form.getByLabel("Entry", { exact: true }).fill("6800.10");
		await expect(form).toContainText(
			`${symbol} moves in steps of 0.25. Check the entry.`,
		);
		await form.getByLabel("Entry", { exact: true }).fill("6800");
		await form.getByLabel("Size, contracts").fill("2");
		await form.getByLabel("Stop", { exact: true }).fill("6790");
		await form.getByText("Closed", { exact: true }).click();
		await form.getByLabel("Exit", { exact: true }).fill("6818");
		await form
			.getByRole("textbox", { name: "Closed" })
			.fill(new Date().toISOString().slice(0, 16));
		await page.screenshot({ path: info.outputPath("log-trade.png") });
		// Trades from before the point value was known counted a point as 1.
		await pointInput.fill("1");
		await form.getByRole("button", { name: /^Log (trade|anyway)/ }).click();
		await expect(form).toBeHidden();

		await openTradePage(page, tradeRow(page, symbol));
		await expect(page.getByText("$36.00").first()).toBeVisible();
		const plan = page.getByRole("region", { name: "Stop and target at entry" });
		await plan.getByRole("button", { name: "Correct stop and target" }).click();
		await plan.getByLabel(POINT, { exact: true }).fill(point);
		await plan.getByLabel("Correction reason").fill("Wrong point value");
		await page.screenshot({
			path: info.outputPath("correct.png"),
			fullPage: true,
		});
		await plan
			.getByRole("button", { name: "Confirm original-plan correction" })
			.click();
		await expect(page.getByText(`$${profit}.00`).first()).toBeVisible();
		await expect(plan).toContainText(`$${risk}.00`);
		await expect(plan).toContainText("1.8R");
		const overflow = await page.evaluate(
			() =>
				document.documentElement.scrollWidth -
				document.documentElement.clientWidth,
		);
		expect(overflow).toBe(0);

		await page.getByRole("button", { name: "Delete trade" }).click();
		await page
			.getByRole("alertdialog", { name: "Delete trade?" })
			.getByRole("button", { name: "Delete permanently" })
			.click();
		await expect(page).toHaveURL(/\/trades(\?|$)/);
	});
