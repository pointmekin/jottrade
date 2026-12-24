import type { Page } from "@playwright/test";
import {
	expect,
	expectListTotal,
	open,
	SeedUser,
	signIn,
	test,
} from "./support";

// Bob Main (scripts/db/seed-trades.ts): SPY closed on 10 Feb 2026 (+15.80),
// QQQ closed on 11 Feb 2026 (-19.00). No spec writes Bob's data.
// This period ends before the last six months, so the strip shows 2 Sep to 28 Feb.
const FEBRUARY = "/trades?period=custom&dateFrom=2026-02-01&dateTo=2026-02-28";

const strip = (page: Page) => page.getByRole("slider", { name: /^Period/ });

const period = (page: Page) => {
	const { searchParams } = new URL(page.url());
	return ["period", "dateFrom", "dateTo"].map((key) => searchParams.get(key));
};

test("a drag, the arrow keys, the buttons and the menu set the same address", async ({
	page,
}) => {
	await signIn(page, SeedUser.Bob);
	await open(page, FEBRUARY);
	await expectListTotal(page, 2, "-$3.20");
	await expect(strip(page)).toHaveAttribute(
		"aria-valuetext",
		/^Feb 1 – Feb 28/,
	);

	await strip(page).focus();
	await page.keyboard.press("ArrowLeft");
	await expect
		.poll(() => period(page))
		.toEqual(["custom", "2026-01-31", "2026-02-27"]);
	await page.keyboard.press("Shift+ArrowLeft");
	await expect
		.poll(() => period(page))
		.toEqual(["custom", "2026-01-26", "2026-02-22"]);
	await page.goBack();
	await expect
		.poll(() => period(page))
		.toEqual(["custom", "2026-01-31", "2026-02-27"]);

	await page.getByText("6M", { exact: true }).click();
	await expect.poll(() => period(page)).toEqual(["180d", null, null]);

	// The strip ignores a drag until the server sends the first day of all time.
	await page.route("**/_serverFn/**", async (route) => {
		await new Promise((resolve) => setTimeout(resolve, 1000));
		await route.continue();
	});
	await page.getByRole("button", { name: /^Period:/ }).click();
	await page.getByRole("button", { name: "All time", exact: true }).click();
	await expect.poll(() => period(page)).toEqual(["all", null, null]);
	// The address changes before the strip does, so wait for the new strip first.
	await expect(
		page.getByRole("button", { name: "Period: All time" }),
	).toBeVisible();
	await expect(strip(page)).toHaveAttribute("aria-busy", "false");

	const box = await strip(page).boundingBox();
	if (!box) throw new Error("The strip is not on the page.");
	await page.mouse.move(box.x + box.width * 0.2, box.y + 20);
	await page.mouse.down();
	await page.mouse.move(box.x + box.width * 0.4, box.y + 20, { steps: 10 });
	await page.mouse.up();
	await expect.poll(() => period(page)[0]).toBe("custom");
	const [, from, to] = period(page);
	expect(from && to && from < to).toBe(true);
});

test("the custom dates refuse an incomplete date and accept an empty one", async ({
	page,
}) => {
	await signIn(page, SeedUser.Bob);
	await open(page, FEBRUARY);
	await page.getByRole("button", { name: /^Period:/ }).click();
	const from = page.getByLabel("From", { exact: true });
	await from.focus();
	await page.keyboard.press("Backspace");
	await page.getByRole("button", { name: "Show these days" }).click();
	await expect(page.getByRole("alert")).toHaveText("Enter a full, real date.");
	expect(period(page)).toEqual(["custom", "2026-02-01", "2026-02-28"]);

	await from.fill("");
	await page.getByRole("button", { name: "Show these days" }).click();
	await expect.poll(() => period(page)).toEqual(["custom", null, "2026-02-28"]);
});

test("a new visit opens on the last three months, and all time is one press away", async ({
	page,
}) => {
	await signIn(page, SeedUser.Sam);
	await open(page, "/trades");
	await expect(page.getByRole("radio", { name: "3M" })).toBeChecked();
	await page.getByRole("button", { name: "Show all time" }).click();
	await expect(page).toHaveURL(/period=all/);
	await expect(page.getByText(/^55 trades, 55 closed/)).toBeVisible();
});

test.describe("in a tall window", () => {
	test.use({ viewport: { width: 1280, height: 1000 } });

	test("a new period keeps the scroll position", async ({ page }) => {
		await signIn(page, SeedUser.Sam);
		await open(page, "/trades?period=all");
		await expect(page.getByText(/^55 trades, 55 closed/)).toBeVisible();
		await page.evaluate(() => window.scrollTo(0, 200));
		const scrollY = () => page.evaluate(() => window.scrollY);
		await strip(page).focus();
		const before = await scrollY();
		expect(before).toBeGreaterThan(100);
		await page.keyboard.press("ArrowLeft");
		await expect.poll(() => period(page)[0]).toBe("custom");
		await expect(page.getByText(/^[1-9]\d* trades, /)).toBeVisible();
		expect(await scrollY()).toBe(before);
	});

	test("a new period keeps the scroll position on Home", async ({ page }) => {
		// Home is shorter than Trades, and it must scroll here.
		await page.setViewportSize({ width: 1280, height: 700 });
		await signIn(page, SeedUser.Sam);
		await open(page, "/home?period=all");
		await expect(
			page.getByRole("region", { name: "Key numbers" }),
		).toBeVisible();
		await page.waitForFunction(
			() => document.documentElement.scrollHeight > window.innerHeight + 300,
		);
		await expect(page.getByText(/^Loading your /)).toHaveCount(0);
		// The slider ignores the keys while it loads.
		await expect(strip(page)).toHaveAttribute("aria-busy", "false");
		await strip(page).focus();
		await page.evaluate(() =>
			window.scrollTo(0, document.documentElement.scrollHeight),
		);
		const scrollY = () => page.evaluate(() => window.scrollY);
		const before = await scrollY();
		// Hold the answers, so the page stays in its loading state.
		let release = () => {};
		const held = new Promise<void>((resolve) => {
			release = resolve;
		});
		await page.route("**/_serverFn/**", async (route) => {
			await held;
			await route.continue();
		});
		await page.keyboard.press("ArrowLeft");
		await expect.poll(() => period(page)[0]).toBe("custom");
		await expect(
			page.getByText("Loading your result", { exact: true }),
		).toBeVisible();
		expect(await scrollY()).toBe(before);
		release();
	});
});

test.describe("on a phone", () => {
	test.use({
		viewport: { width: 320, height: 640 },
		hasTouch: true,
		isMobile: true,
	});

	test("a touch drag chooses days, does not scroll the page and asks the server once", async ({
		page,
	}) => {
		await signIn(page, SeedUser.Bob);
		await open(page, FEBRUARY);
		await expectListTotal(page, 2, "-$3.20");
		const box = await strip(page).boundingBox();
		if (!box) throw new Error("The strip is not on the page.");

		let requests = 0;
		page.on("request", (request) => {
			if (request.url().includes("_serverFn")) requests += 1;
		});
		const client = await page.context().newCDPSession(page);
		const touch = (type: string, x?: number, y = 0) =>
			client.send("Input.dispatchTouchEvent", {
				type: type as "touchStart",
				touchPoints:
					x === undefined
						? []
						: [{ x: box.x + box.width * x, y: box.y + 20 + y }],
			});
		await touch("touchStart", 0.1);
		for (let step = 1; step <= 40; step++)
			await touch("touchMove", 0.1 + step * 0.015, -step);
		await touch("touchEnd");

		await expect.poll(() => period(page)[1]).not.toBe("2026-02-01");
		await expect.poll(() => requests).toBeGreaterThan(0);
		await expect(
			page.getByRole("button", { name: "Show all time" }),
		).toBeVisible();
		// One read for each time the finger rests, not one for each of the 40 moves.
		expect(requests).toBeLessThanOrEqual(8);
		expect(await page.evaluate(() => window.scrollY)).toBe(0);
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth - window.innerWidth,
			),
		).toBeLessThanOrEqual(0);
	});
});
