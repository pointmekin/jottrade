import {
	expect,
	open,
	openTradePage,
	SeedUser,
	signIn,
	test,
	tradeRow,
} from "./support";

for (const width of [1440, 768, 390, 375, 320]) {
	test.describe(`risk capture at ${width}px`, () => {
		test.use({ viewport: { width, height: 812 } });

		test("explains invalid optional inputs and saves the corrected draft by keyboard", async ({
			page,
		}) => {
			const symbol = `RISK${width}`;
			await signIn(page, SeedUser.Erin);
			await open(page, "/trades");
			await page.getByRole("button", { name: "Log trade" }).click();
			const form = page.getByRole("dialog", { name: "Log trade" });
			await form.getByLabel("Symbol", { exact: true }).fill(symbol);
			await form.getByLabel("Entry", { exact: true }).fill("100");
			await form.getByLabel("Size, units").fill("2");
			const more = form.getByText(/confidence and note$/);
			await more.click();
			await form.getByLabel("Note", { exact: true }).fill("Keep this draft.");
			// Focus order: the stop is always in view, the balance is behind the fold.
			const fields = [
				["Stop", "bad", "90", "Enter a positive decimal number."],
				[
					"Balance when you opened it",
					"bad",
					"",
					"Balance must be nonnegative.",
				],
				[
					"Confirm unit-based quantity: quote currency",
					"US1",
					"USD",
					"Enter a three-letter quote currency, e.g. USD, or leave blank.",
				],
			] as const;
			for (const [label, invalid] of fields)
				await form.getByLabel(label, { exact: true }).fill(invalid);
			await more.click();
			await expect(form.getByLabel("Balance when you opened it")).toBeHidden();
			const submit = form.getByRole("button", { name: /^Log (trade|anyway)/ });
			await expect(submit).toBeInViewport({ ratio: 1 });
			await submit.focus();
			await page.keyboard.press("Enter");
			for (const [label, , valid, message] of fields) {
				const input = form.getByLabel(label, { exact: true });
				await expect(input).toBeFocused();
				await expect(input).toBeInViewport();
				await expect(input).toHaveAttribute("aria-invalid", "true");
				await expect(input).toHaveAccessibleDescription(
					new RegExp(message.replaceAll(".", "\\.")),
				);
				await input.fill(valid);
				await page.keyboard.press("Tab");
				await expect(input).not.toBeFocused();
				await expect(submit).toBeInViewport({ ratio: 1 });
				await submit.focus();
				await page.keyboard.press("Enter");
			}
			await expect(form).toBeHidden();
			await page.reload();
			await openTradePage(page, tradeRow(page, symbol));
			await expect(page.getByRole("heading", { name: symbol })).toBeVisible();
			const note = page.getByRole("textbox", { name: "Your note" });
			await expect(note).toHaveValue("Keep this draft.");
			await expect(
				page.getByRole("img", { name: /^Entry 100; Stop 90\. / }),
			).toBeVisible();
			await expect(
				page.getByRole("region", { name: "Stop and target at entry" }),
			).toContainText("$20.00");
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
	});
}
