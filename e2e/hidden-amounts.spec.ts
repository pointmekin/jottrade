import { readdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import {
	AMOUNT,
	amountsNow,
	amountsSeen,
	DOTS,
	PAGES,
	PHONE,
	recordAmounts,
	setHidden,
	settle,
	signUpWithEverything,
} from "./hidden-amounts";
import { expect, open, test } from "./support";

const ROUTES_DIR = new URL("../src/routes/_authenticated/", import.meta.url)
	.pathname;

test("the list of pages has every signed-in route", () => {
	const files = readdirSync(ROUTES_DIR).map((file) =>
		file.replace(/\.tsx$/, ""),
	);
	// /connect stands alone: it shows no amount, and it has no Find or ask to hide one.
	const covered = [...PAGES.flatMap((item) => item.files), "connect"];
	expect(new Set(covered)).toEqual(new Set(files));
});

/** Hides the amounts on the open page, loads it again, and shows them again. */
async function checkPage(page: Page, path: string, hasAmounts = false) {
	await open(page, path);
	await settle(page);
	if (hasAmounts)
		await expect
			.poll(() => amountsSeen(page), "the record with the switch off")
			.not.toEqual([]);
	await setHidden(page, true);
	expect(await amountsNow(page), "after the switch").toEqual([]);

	const response = await page.reload({ waitUntil: "domcontentloaded" });
	expect(await response?.text(), "server HTML").not.toMatch(AMOUNT);
	await settle(page);
	if (hasAmounts) await expect(page.getByText(DOTS).first()).toBeAttached();
	expect(await amountsSeen(page), "during the load").toEqual([]);

	await setHidden(page, false);
	if (hasAmounts)
		expect(await amountsNow(page), "after one press").not.toEqual([]);
}

/** Each part has its own user, so the parts run at the same time. */
const PARTS = [0, 1, 2, 3];
const DEVICES = [
	{ device: "desktop", viewport: { width: 1280, height: 900 } },
	{ device: "phone", viewport: PHONE },
];
for (const { device, viewport, part } of DEVICES.flatMap((item) =>
	PARTS.map((part) => ({ ...item, part })),
))
	test(`no signed-in page shows an amount with the switch on, ${device}, part ${part + 1}`, async ({
		page,
	}) => {
		test.setTimeout(120_000);
		const ids = await signUpWithEverything(page);
		await page.setViewportSize(viewport);
		await recordAmounts(page);
		const pages = PAGES.filter((_, index) => index % PARTS.length === part);
		for (const { path, hasAmounts } of pages)
			await test.step(path(ids), () => checkPage(page, path(ids), hasAmounts));
	});

test("the parts that open on a page hide the amounts", async ({ page }) => {
	test.setTimeout(120_000);
	const ids = await signUpWithEverything(page);
	await recordAmounts(page);
	await open(page, "/home?period=all");
	await settle(page);
	await setHidden(page, true);
	await page.reload();
	await settle(page);

	const result = page.getByRole("region", { name: "Result", exact: true });
	await result.getByRole("button", { name: "Chart" }).click();
	for (const name of ["Notes", "Drop from peak"])
		await page.getByRole("menuitemcheckbox", { name }).click();
	await page.getByRole("menuitemradio", { name: "Balance" }).click();
	await page.keyboard.press("Escape");
	const line = result.getByRole("slider", { name: /by day/ });
	await line.press("Home");
	await expect(line).toHaveAttribute("aria-valuetext", new RegExp(DOTS));
	for (const name of [/^Average trade/, /^Average win and loss/])
		await result.getByRole("button", { name }).hover();
	await page.getByRole("region", { name: "Today" }).getByRole("button").hover();
	await expect(
		page.getByRole("tooltip").filter({ hasText: `Closed today` }),
	).toContainText(DOTS);
	await page
		.getByRole("list", { name: "Open positions" })
		.getByRole("button")
		.first()
		.click();

	const strip = page.getByRole("slider", { name: /period|days/i }).first();
	const box = await strip.boundingBox();
	for (let share = 0.05; box && share < 1; share += 0.1)
		await page.mouse.move(box.x + box.width * share, box.y + 10);

	await page.getByRole("button", { name: "Log trade" }).click();
	const form = page.getByRole("dialog", { name: "Log trade" });
	await form.getByLabel("Symbol").fill("EURUSD");
	await expect(form).toContainText(DOTS);
	// A tooltip that still closes takes the Escape press. It is hidden from roles below the form.
	await expect(page.locator('[role="tooltip"]')).toHaveCount(0);
	await page.keyboard.press("Escape");
	await expect(form).toHaveCount(0);

	await page.keyboard.press("ControlOrMeta+k");
	await page.getByRole("combobox", { name: "Find or ask" }).fill("eurusd");
	await expect(page.getByRole("dialog")).toContainText(DOTS);
	await page.keyboard.press("Escape");

	await open(page, "/settings/brokers");
	await page
		.getByRole("button", { name: "Balance check and recent syncs" })
		.click();
	await expect(page.getByText("Used margin").locator("..")).toContainText(DOTS);

	await open(page, "/insights/performance?period=all");
	await page.getByRole("button", { name: "Win rate by month" }).click();
	await page.getByRole("menuitemradio", { name: "Average trade" }).click();
	await page.keyboard.press("Escape");
	await expect(
		page.getByRole("slider", { name: /^Average trade by month/ }),
	).toHaveAttribute("aria-valuetext", new RegExp(DOTS));
	await expect(
		page.getByRole("region", { name: "Each month" }).getByRole("table"),
	).toContainText(DOTS);

	await open(page, "/insights/rules?period=all");
	await page
		.getByRole("button", { name: /^Show \d+ breaks? of/ })
		.first()
		.click();
	await expect(page.getByText(`${DOTS} of ${DOTS}`).first()).toBeVisible();

	await open(page, `/trades/${ids.closed}`);
	await settle(page);
	for (const summary of await page.locator("summary").all())
		if (await summary.isVisible()) await summary.click();
	expect(await amountsSeen(page)).toEqual([]);
});

test("a saved limit shows only in the field with the focus", async ({
	page,
}) => {
	await signUpWithEverything(page);
	await open(page, "/settings/rules");
	const risk = page.getByLabel(/^Max risk per trade \(USD\)/);
	const loss = page.getByLabel("Daily loss limit");
	await expect(risk).toHaveValue("11.11");
	await setHidden(page, true);
	await expect(risk).toHaveValue(DOTS);
	await expect(loss).toHaveValue(DOTS);
	await expect(page.getByLabel("Max trades per day")).toHaveValue("2");
	// Typing after a Tab press replaces the limit, as in each other field.
	await page.getByRole("button", { name: "Show amounts" }).focus();
	await risk.focus();
	await page.keyboard.type("12.5");
	await expect(risk).toHaveValue("12.5");
	await expect(loss).toHaveValue(DOTS);
	await page.getByRole("button", { name: "Save rules" }).click();
	await expect(page.getByText("Rules saved.")).toBeVisible();
	await risk.focus();
	await expect(risk).toHaveValue("12.5");
	await loss.focus();
	await expect(loss).toHaveValue("22.22");
});

test("on a phone, the account menu hides the amounts, and one press shows them again", async ({
	page,
}) => {
	await page.setViewportSize(PHONE);
	await signUpWithEverything(page);
	await open(page, "/calendar?year=2026&month=2");
	const day = page.getByRole("button", { name: /February 10/ });
	await expect(day).toHaveText(/[+-]\d/);
	const dayText = await day.textContent();
	await expect(page.getByRole("button", { name: "Show amounts" })).toHaveCount(
		0,
	);

	await page.getByRole("button", { name: /Hidden Main/ }).click();
	const item = page.getByRole("menuitemcheckbox", { name: "Hide amounts" });
	await expect(item).not.toBeChecked();
	await item.click();
	await expect(item).toBeChecked();
	await page.keyboard.press("Escape");
	// The short amounts of a narrow day have no currency symbol.
	await expect(day).toHaveText(/••••$/);
	const tints = await page.locator("[data-day]").evaluateAll((days) =>
		days.flatMap((one) => {
			const { background } = (one as HTMLElement).style;
			return background ? [background.split("%")[0].split(" ").at(-1)] : [];
		}),
	);
	expect(new Set(tints).size, "one strength of green and red").toBe(1);

	await page.reload();
	await expect(day).toHaveText(/••••/);
	await page.getByRole("button", { name: "Show amounts" }).click();
	await expect(day).toHaveText(dayText ?? "");
	await page.reload();
	await expect(day).toHaveText(dayText ?? "");
});

test("the landing page keeps its sample amounts", async ({ page }) => {
	const errors: string[] = [];
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	page.on("pageerror", (error) => errors.push(error.message));
	await page.addInitScript(() =>
		localStorage.setItem(
			"jottrade.hidden-amounts",
			JSON.stringify({ state: { isHidden: true }, version: 1 }),
		),
	);
	await open(page, "/");
	await expect(page.locator("body")).toContainText(AMOUNT);
	await expect(page.locator("body")).not.toContainText(DOTS);
	expect(errors).toEqual([]);
});
