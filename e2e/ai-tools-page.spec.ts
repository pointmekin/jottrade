import { expect, open, SeedUser, signIn, test } from "./support";

const ON = process.env.VERIFY_BASE_URL ?? "";
const HOSTED = "jottrade.vercel.app";

for (const { state, url, says } of [
	{ state: "on", url: ON, says: "This server has a connection for AI tools." },
	{
		state: "off",
		url: process.env.VERIFY_CLOSED_URL ?? "",
		says: "This server has no connection for AI tools",
	},
])
	test.describe(`with AI connections ${state}`, () => {
		test.use({ baseURL: url });

		test("the page and /llms.txt say so", async ({ page, request }) => {
			await open(page, "/ai-tools");
			await expect(page.getByText(says)).toBeVisible();
			const answer = await request.get("/llms.txt");
			expect(answer.status()).toBe(200);
			expect(answer.headers()["content-type"]).toContain("text/plain");
			const text = await answer.text();
			expect(text).toMatch(/^# JotTrade\n/);
			expect(text.includes(`${ON}/mcp`)).toBe(state === "on");
			expect(text.includes("no connection for AI tools")).toBe(state === "off");
		});
	});

test("the files for automatic tools name this server", async ({ request }) => {
	for (const path of ["/robots.txt", "/sitemap.xml", "/llms.txt"]) {
		const answer = await request.get(path);
		expect(answer.status(), path).toBe(200);
		const text = await answer.text();
		expect(text, path).toContain(ON);
		expect(text, path).not.toContain(HOSTED);
	}
	const pages = (await (await request.get("/sitemap.xml")).text()).matchAll(
		/<loc>(.*?)<\/loc>/g,
	);
	expect([...pages].map(([, address]) => address)).toEqual([
		`${ON}/`,
		`${ON}/ai-tools`,
	]);
});

test.describe("without scripts", () => {
	test.use({ javaScriptEnabled: false });

	test("the page is complete, and it is true for each server", async ({
		page,
	}) => {
		await open(page, "/ai-tools");
		for (const name of [
			"Connect a tool",
			"What you can ask",
			"What leaves your journal",
			"End a connection",
		])
			await expect(page.getByRole("heading", { name })).toBeVisible();
		await expect(
			page.getByText("If it is off, the server has no connection"),
		).toBeVisible();
		await page.getByRole("link", { name: "See if this server has it" }).click();
		await expect(page).toHaveURL(/\/llms\.txt$/);
	});
});

test("the landing page and Settings open the page", async ({ page }) => {
	await open(page, "/");
	await page.getByRole("link", { name: "AI tools" }).click();
	await expect(
		page.getByRole("heading", { name: "Ask an AI tool about your trades" }),
	).toBeVisible();

	await signIn(page, SeedUser.Alice);
	await open(page, "/settings/data");
	await page.getByRole("link", { name: /^How to connect/ }).click();
	await expect(page).toHaveURL(/\/ai-tools$/);
});

for (const width of [320, 390, 1440])
	test(`the page is not wider than a ${width}px window`, async ({ page }) => {
		await page.setViewportSize({ width, height: 700 });
		await open(page, "/ai-tools");
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth - window.innerWidth,
			),
		).toBeLessThanOrEqual(0);
	});
