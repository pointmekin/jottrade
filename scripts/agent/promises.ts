import { expect, type Page } from "@playwright/test";

const CANDLE = "Wait for the candle to close.";
const DAYS: { day: string; promise: string; answer?: "Kept it" | "Did not" }[] =
	[
		{ day: "2026-12-18", promise: CANDLE },
		{ day: "2026-12-21", promise: "Two trades at most.", answer: "Did not" },
		{ day: "2026-12-22", promise: "No trades at the open.", answer: "Kept it" },
		{ day: "2026-12-23", promise: "Write the plan before the first trade." },
		{ day: "2026-12-24", promise: CANDLE, answer: "Kept it" },
		{ day: "2026-12-28", promise: "Stop after two losses.", answer: "Did not" },
		{
			day: "2026-12-29",
			promise: "Use half the size on Friday.",
			answer: "Kept it",
		},
	];

/** Each day answers the promise of the day before it, then makes its own. */
export async function keepPromises(page: Page) {
	await page.goto("/reviews");
	await page.getByLabel("IANA timezone").fill("UTC");
	await page.getByRole("button", { name: "Save review preferences" }).click();
	await expect(page.getByText("Review preferences saved")).toBeVisible();
	for (const { day, promise, answer } of DAYS) {
		await page.goto(`/reviews?kind=DAILY&day=${day}`);
		const last = page.getByRole("region", { name: "Last promise" });
		if (answer) {
			await last.getByRole("button", { name: answer }).click();
			await expect(last.getByRole("button", { name: "Undo" })).toBeEnabled();
		}
		await page.getByLabel("One thing to do differently tomorrow").fill(promise);
		await page.getByRole("button", { name: "Finish review" }).click();
		await expect(
			page.getByRole("button", { name: "Reopen review" }),
		).toBeVisible();
	}
}
