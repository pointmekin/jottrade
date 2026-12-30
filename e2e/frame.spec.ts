import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { Client } from "pg";
import {
	expect,
	open,
	openTradePage,
	SEED_PASSWORD,
	SeedUser,
	signIn,
	test,
	tradeRow,
} from "./support";

const PAGES = ["Home", "Trades", "Calendar", "Insights", "Reviews"];
const LAST_ACCOUNT = "Account 15 with a name long enough to need a second line";

/** A new user with 15 accounts, because no other spec may see them. */
async function signUpWithAccounts(page: Page) {
	const email = `frame-${randomUUID()}@jottrade.test`;
	const signUp = await page.request.post("/api/auth/sign-up/email", {
		data: { name: "Frame Fixture", email, password: SEED_PASSWORD },
	});
	expect(signUp.ok(), `sign up ${email}`).toBe(true);
	const database = new Client({
		connectionString: process.env.VERIFY_DATABASE_URL,
	});
	await database.connect();
	await database.query(
		`INSERT INTO portfolios (user_id, name, currency, is_default, created_at)
		 SELECT u.id, CASE n WHEN 15 THEN $2 ELSE 'Account ' || n END, 'USD', false,
			now() + n * interval '1 second'
		 FROM "user" u, generate_series(2, 15) n WHERE u.email = $1`,
		[email, LAST_ACCOUNT],
	);
	await database.end();
}

test("an old address opens the new page with every search param and the hash", async ({
	page,
}) => {
	await signIn(page, SeedUser.Alice);

	await open(
		page,
		"/dashboard?period=custom&from=2026-02-01&dateTo=2026-02-28&symbol=AAPL&utm=mail#rule-compliance",
	);
	await expect(page.getByRole("heading", { name: "Home" })).toBeVisible();
	const home = new URL(page.url());
	expect(home.pathname).toBe("/home");
	expect(home.hash).toBe("#rule-compliance");
	expect(Object.fromEntries(home.searchParams)).toMatchObject({
		period: "custom",
		dateTo: "2026-02-28",
		symbol: "AAPL",
		utm: "mail",
	});
	await expect(
		page.getByRole("button", { name: /^Period: Feb 1 – Feb 28/ }),
	).toBeVisible();

	await open(page, "/journal?view=trades&page=1&symbol=AAPL&utm=mail");
	await expect(
		page.getByRole("heading", { name: "Trades", exact: true }),
	).toBeVisible();
	await expect(page).toHaveURL(
		/\/trades\?view=trades&page=1&symbol=AAPL&utm=mail/,
	);

	await open(page, "/trades?period=all");
	await openTradePage(page, tradeRow(page, "AAPL").first());
	await expect(page).toHaveURL(/\/trades\/\d+(\?|$)/);
	const { pathname } = new URL(page.url());
	await open(page, `${pathname.replace("/trades/", "/journal/")}?utm=mail`);
	await expect(page).toHaveURL(new RegExp(`${pathname}\\?utm=mail$`));
	await expect(page.getByRole("heading", { name: "AAPL" })).toBeVisible();
});

test("N opens Log trade from a page, and focus goes back to its button", async ({
	page,
}) => {
	await signIn(page, SeedUser.Sam);
	await open(page, "/calendar");
	const logTrade = page.getByRole("button", { name: /^Log trade/ });
	const form = page.getByRole("dialog", { name: "Log trade" });
	await expect(page.getByRole("button", { name: /Sam Main/ })).toBeVisible();
	// The sidebar shows before the page that holds the button.
	await expect(logTrade).toBeVisible();

	await page.keyboard.press("n");
	await expect(form).toBeVisible();
	const symbol = form.getByRole("textbox", { name: "Symbol" });
	await symbol.focus();
	await page.keyboard.press("n");
	await expect(symbol).toHaveValue("n");
	await expect(form).toHaveCount(1);
	await symbol.fill("");
	await page.keyboard.press("Escape");
	await expect(form).toBeHidden();
	await expect(logTrade).toBeFocused();

	await page.keyboard.press("ControlOrMeta+k");
	await expect(page.getByRole("dialog", { name: "Find or ask" })).toBeVisible();
	await page.keyboard.press("n");
	await expect(form).toBeHidden();
});

test("accounts that do not load can be retried from the menu", async ({
	page,
}) => {
	await signIn(page, SeedUser.Bob);
	let isDown = true;
	await page.route("**/_serverFn/**", async (route) => {
		const response = await route.fetch();
		const body = await response.text();
		if (isDown && body.includes("tradeCount") && body.includes("isDefault"))
			await route.abort();
		else await route.fulfill({ response, body });
	});
	await open(page, "/settings");
	const trigger = page.getByRole("button", { name: /Accounts did not load/ });
	await trigger.focus();
	await page.keyboard.press("Enter");
	const menu = page.getByRole("menu");
	await expect(menu.getByRole("alert")).toBeVisible();
	const retry = menu.getByRole("menuitem", { name: "Retry", exact: true });
	await retry.focus();
	await page.keyboard.press("Enter");
	await expect(menu.getByRole("menuitem", { name: "Retrying…" })).toBeFocused();
	await expect(retry).toBeFocused();

	isDown = false;
	await page.keyboard.press("Enter");
	await expect(menu.getByRole("menuitem", { name: /^Bob Main/ })).toBeVisible();
	await expect(
		menu.getByRole("menuitem", { name: /^All accounts/ }),
	).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(page.getByRole("button", { name: /^Bob Main/ })).toBeFocused();
});

for (const viewport of [
	{ width: 320, height: 568 },
	{ width: 768, height: 400 },
]) {
	test(`15 accounts and every page are reachable at ${viewport.width} by ${viewport.height}`, async ({
		page,
	}) => {
		await page.setViewportSize(viewport);
		await page.emulateMedia({ reducedMotion: "reduce" });
		await signUpWithAccounts(page);
		await open(page, "/home");
		const trigger = page.getByRole("button", { name: /^Main account/ });
		await expect(trigger).toBeInViewport({ ratio: 1 });

		await trigger.focus();
		await page.keyboard.press("Enter");
		const menu = page.getByRole("menu");
		await expect(menu).toBeInViewport({ ratio: 1 });
		await expect(menu).toHaveCSS("animation-name", "none");
		for (const name of [/^New account/, /^Settings/, /^Profile/, /^Sign out/])
			await expect(menu.getByRole("menuitem", { name })).toBeInViewport({
				ratio: 1,
			});
		await expect(
			menu.getByRole("menuitem", { name: /^Main account/ }),
		).toBeInViewport({ ratio: 1 });
		const last = menu.getByRole("menuitem", { name: new RegExp(LAST_ACCOUNT) });
		await expect(last).not.toBeInViewport();
		await expect(
			menu.getByRole("menuitem", { name: /^All accounts/ }),
		).toBeFocused();
		const hideAmounts = menu.getByRole("menuitemcheckbox", {
			name: "Hide amounts",
		});
		await expect(hideAmounts).toBeInViewport({ ratio: 1 });
		await page.keyboard.press("End");
		for (const item of [
			menu.getByRole("menuitem", { name: /^Sign out/ }),
			menu.getByRole("menuitem", { name: /^Profile/ }),
			menu.getByRole("menuitem", { name: /^Settings/ }),
			hideAmounts,
			menu.getByRole("menuitem", { name: /^New account/ }),
		]) {
			await expect(item).toBeFocused();
			await page.keyboard.press("ArrowUp");
		}
		await expect(last).toBeFocused();
		await expect(last).toBeInViewport({ ratio: 1 });
		await page.keyboard.press("Enter");

		await expect(menu).toBeHidden();
		const switched = page.getByRole("button", {
			name: new RegExp(`^${LAST_ACCOUNT}`),
		});
		await expect(switched).toBeFocused();
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth - window.innerWidth,
			),
		).toBe(0);

		for (const name of PAGES) {
			await page.getByRole("link", { name: new RegExp(`^${name}`) }).click();
			await expect(
				page.getByRole("heading", { name, exact: true, level: 1 }),
			).toBeVisible();
			await expect(switched).toBeInViewport({ ratio: 1 });
		}
		const isPhone = viewport.width < 768;
		for (const [name, title] of [
			["Settings", "Settings"],
			["Profile", isPhone ? "Profile and security" : "Settings"],
		]) {
			await switched.click();
			await menu
				.getByRole("menuitem", { name: new RegExp(`^${name}`) })
				.click();
			await expect(
				page.getByRole("heading", { name: title, exact: true, level: 1 }),
			).toBeVisible();
		}

		await switched.click();
		await menu.getByRole("menuitem", { name: "New account" }).click();
		const dialog = page.getByRole("dialog", { name: "New account" });
		await expect(dialog).toBeVisible();
		await page.keyboard.press("Escape");
		await expect(dialog).toBeHidden();
		await expect(switched).toBeFocused();
	});
}
