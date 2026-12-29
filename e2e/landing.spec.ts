import type { Page } from "@playwright/test";
import { expect, open, test } from "./support";

const progressOf = (page: Page) =>
	page
		.locator("#rules")
		.evaluate((scene) =>
			Number(getComputedStyle(scene).getPropertyValue("--p")),
		);

const scrollTo = (page: Page, id: string, share: number) =>
	page.locator(id).evaluate((scene, part) => {
		const { top, height } = scene.getBoundingClientRect();
		window.scrollBy(0, top + (height - window.innerHeight) * part);
	}, share);

/** A script has the page when it writes the progress of the scroll. */
const ready = (page: Page) => expect.poll(() => progressOf(page)).toBe(0);

test("the scroll plays the size, until the visitor takes it", async ({
	page,
}) => {
	await open(page, "/");
	await ready(page);
	const panel = page.getByRole("region", { name: "Try the rule check" });
	const size = panel.getByRole("slider", { name: "Size, lots" });

	await scrollTo(page, "#rules", 0);
	await expect(size).toHaveValue("0.05");
	await expect(panel.getByRole("button", { name: "Log trade" })).toBeVisible();
	await scrollTo(page, "#rules", 1);
	await expect(size).toHaveValue("0.22");
	await expect(
		panel.getByRole("button", { name: "Log anyway, breaks 2 rules" }),
	).toBeVisible();

	await size.press("Home");
	await expect(size).toHaveValue("0.01");
	await scrollTo(page, "#rules", 0.6);
	await expect.poll(() => progressOf(page)).toBeCloseTo(0.6, 1);
	await expect(size).toHaveValue("0.01");
	await panel.getByRole("button", { name: "Log trade" }).click();
	await expect(panel.getByText("nothing is saved")).toBeVisible();
});

test("a scene plays one time when it comes into view", async ({ page }) => {
	await open(page, "/");
	await ready(page);
	const trades = page.locator(".scene", { hasText: "Fri Dec 18" });
	const first = trades.getByRole("listitem").first();
	await expect(trades).toHaveAttribute("data-play", "wait");
	await expect(first).toHaveCSS("opacity", "0");

	await trades.scrollIntoViewIfNeeded();
	await expect(trades).toHaveAttribute("data-play", "run");
	await expect(first).toHaveCSS("opacity", "1");
	await expect(first).toHaveCSS("transform", "matrix(1, 0, 0, 1, 0, 0)");

	await page.evaluate(() => window.scrollTo(0, 0));
	await expect(first).toHaveCSS("opacity", "1");
});

test("a habit, the days and the cards answer the visitor", async ({ page }) => {
	await open(page, "/");
	await ready(page);

	await page.getByRole("button", { name: /^Chased 23 trades/ }).click();
	await expect(page.getByText("Your result: +$872.98")).toBeVisible();
	await page.getByRole("button", { name: /^Moved stop 21 trades/ }).click();
	await expect(page.getByText("Without them: +$1,682.58")).toBeVisible();

	const days = page.getByRole("slider", { name: "Days of the sample" });
	await days.scrollIntoViewIfNeeded();
	const box = await days.boundingBox();
	if (!box) throw new Error("The strip has no box.");
	await page.mouse.move(box.x + box.width * 0.2, box.y + 40);
	await page.mouse.down();
	await page.mouse.move(box.x + box.width * 0.4, box.y + 40, { steps: 5 });
	await page.mouse.up();
	const chosen = await days.getAttribute("aria-valuetext");
	await page.mouse.wheel(0, 300);
	await expect(days).toHaveAttribute("aria-valuetext", chosen ?? "");
	await days.press("ArrowRight");
	await expect(days).not.toHaveAttribute("aria-valuetext", chosen ?? "");

	const later = page.getByRole("button", { name: "Later", exact: true });
	for (const left of ["3 left", "2 left", "1 left", "All done"]) {
		await later.click();
		await expect(page.getByText(left, { exact: true })).toBeVisible();
	}
	await page.getByRole("button", { name: "Again" }).click();
	await expect(page.getByText("4 left", { exact: true })).toBeVisible();
});

for (const { name, options } of [
	{ name: "reduced motion", options: { reducedMotion: "reduce" as const } },
	{ name: "no scripts", options: { javaScriptEnabled: false } },
])
	test(`with ${name}, each scene is finished`, async ({ browser, baseURL }) => {
		const context = await browser.newContext({ ...options, baseURL });
		const page = await context.newPage();
		await open(page, "/");
		await expect(
			page.getByText("Waited for the retest. It came.").first(),
		).toBeVisible();
		await expect(
			page.getByRole("button", { name: "Log anyway, breaks 2 rules" }),
		).toBeVisible();
		await expect(page.locator("#rules")).not.toHaveAttribute("style", /--p/);
		await expect(page.locator("[data-play]")).toHaveCount(0);
		await context.close();
	});

for (const width of [320, 390, 820, 1440])
	test(`the page is not wider than a ${width}px window`, async ({ page }) => {
		await page.setViewportSize({ width, height: 700 });
		await open(page, "/");
		await ready(page);
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth - window.innerWidth,
			),
		).toBeLessThanOrEqual(0);
	});

test("the first answer holds the text, the styles and the facts for a search engine", async ({
	request,
}) => {
	const html = await (await request.get("/")).text();
	expect(html).toContain("cost you money.");
	expect(html).toContain('<link rel="canonical"');
	expect(html).toContain('"@type":"WebApplication"');
	expect(html).toContain("--poster:");
	expect(html).not.toContain('rel="stylesheet"');
	expect(html).not.toContain('<link rel="modulepreload" href');
	for (const path of ["/share.png", "/sitemap.xml", "/robots.txt"])
		expect((await request.get(path)).status(), path).toBe(200);

	const app = await (await request.get("/sign-in")).text();
	expect(app).toContain('rel="stylesheet"');
	expect(app).not.toContain("--poster:");
});

test("the page starts without an error, and the next page keeps the styles", async ({
	page,
}) => {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	await open(page, "/");
	await ready(page);
	await page
		.getByRole("navigation", { name: "Main" })
		.getByRole("link", { name: "Sign in" })
		.click();
	const heading = page.getByRole("heading", { level: 1 });
	await expect(page).toHaveURL(/sign-in/);
	await expect(heading).toHaveCSS("font-weight", "500");
	expect(errors).toEqual([]);
});

test("an unknown address keeps the navigation of the app", async ({ page }) => {
	await open(page, "/no-such-page");
	await expect(
		page.getByRole("heading", { name: "This page is not here" }),
	).toBeVisible();
	await expect(
		page.getByRole("complementary", { name: "Sidebar" }),
	).toBeVisible();
});
