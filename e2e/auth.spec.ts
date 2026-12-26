import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import {
	expect,
	fillOpened,
	open,
	openTradePage,
	SEED_PASSWORD,
	SeedUser,
	signIn,
	test,
	tradeRow,
} from "./support";

test("a protected page sends a signed-out visitor to sign in", async ({
	page,
}) => {
	await open(page, "/trades");

	await expect(page).toHaveURL(/\/sign-in\?next=%2Ftrades/);
	await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
});

test("sign in with email keeps the session after a reload", async ({
	page,
}) => {
	await open(page, "/sign-in");
	await page.getByLabel("Email").fill(SeedUser.Alice);
	await page.getByLabel("Password", { exact: true }).fill(SEED_PASSWORD);
	await page.getByRole("button", { name: "Sign in", exact: true }).click();

	await expect(page.getByRole("heading", { name: "Home" })).toBeVisible();
	await page.reload();
	await expect(page.getByRole("heading", { name: "Home" })).toBeVisible();
	await page.getByRole("button", { name: /Main USD/ }).click();
	await expect(
		page.getByRole("menuitem", { name: `Profile ${SeedUser.Alice}` }),
	).toBeVisible();
});

async function signInWithForm(page: Page) {
	await page.getByLabel("Email").fill(SeedUser.Alice);
	await page.getByLabel("Password", { exact: true }).fill(SEED_PASSWORD);
	await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

test("sign-in returns to the page that the visitor asked for", async ({
	page,
}) => {
	await open(page, "/trades?period=all&symbol=AAPL");
	await expect(page).toHaveURL(/\/sign-in\?next=/);
	await signInWithForm(page);

	await expect(page.getByRole("heading", { name: "Trades" })).toBeVisible();
	await expect(page).toHaveURL(/\/trades\?.*symbol=AAPL/);
});

/** Holds the matching requests until the returned function runs. */
async function hold(page: Page, url: string) {
	let release = () => {};
	const released = new Promise<void>((resolve) => {
		release = resolve;
	});
	await page.route(url, async (route) => {
		await released;
		await route.continue();
	});
	return release;
}

test("sign-in keeps the text and the return address of a visitor who is faster than the scripts", async ({
	page,
}) => {
	const problems: string[] = [];
	page.on("console", (message) => {
		if (message.type() === "error") problems.push(message.text());
	});
	page.on("pageerror", (error) => problems.push(error.message));
	const requests: string[] = [];
	page.on("request", (request) => requests.push(request.url()));
	const release = await hold(page, "**/assets/*.js");
	const address = "/sign-in?next=%2Ftrades%3Fsymbol%3DAAPL";
	await page.goto(address, { waitUntil: "commit" });

	await page.getByLabel("Email").fill(SeedUser.Alice);
	const password = page.getByLabel("Password", { exact: true });
	await password.fill(SEED_PASSWORD);
	await password.press("Enter");
	const submit = page.getByRole("button", { name: "Sign in", exact: true });
	await expect(submit).toBeDisabled();
	expect(page.url()).toContain(address);

	release();
	await expect(submit).toBeEnabled();
	await expect(page.getByLabel("Email")).toHaveValue(SeedUser.Alice);
	await expect(password).toHaveValue(SEED_PASSWORD);
	await submit.click();

	await expect(page).toHaveURL(/\/trades\?.*symbol=AAPL/);
	await expect(
		page.getByRole("heading", { name: "Trades", exact: true }),
	).toBeVisible();
	expect(requests.filter((url) => url.includes(SEED_PASSWORD))).toEqual([]);
	expect(problems).toEqual([]);
});

for (const { path, submit } of [
	{ path: "/sign-in", submit: "Sign in" },
	{ path: "/sign-up", submit: "Create account" },
])
	test(`${path} locks its buttons for a signed-in visitor during a slow session check`, async ({
		page,
	}) => {
		await signIn(page, SeedUser.Alice);
		const release = await hold(page, "**/api/auth/get-session");
		const check = page.waitForRequest("**/api/auth/get-session");
		await open(page, path);
		// The scripts are ready when the page asks for the session.
		await check;

		await page.getByLabel("Email").fill(SeedUser.Bob);
		await expect(
			page.getByRole("button", { name: submit, exact: true }),
		).toBeDisabled();
		await expect(
			page.getByRole("button", { name: /with Google$/ }),
		).toBeDisabled();

		release();
		await expect(page.getByRole("heading", { name: "Home" })).toBeVisible();
	});

test("a failed session check does not lock a visitor out", async ({ page }) => {
	await page.route(
		"**/api/auth/get-session",
		(route) => route.fulfill({ status: 500 }),
		{ times: 1 },
	);
	await open(page, "/sign-in?next=%2Ftrades");
	await signInWithForm(page);

	await expect(page.getByRole("heading", { name: "Trades" })).toBeVisible();
});

test("a visitor creates an account with the form and starts on Home", async ({
	page,
}) => {
	const email = `sign-up-${randomUUID()}@jottrade.test`;
	await open(page, "/sign-up");
	await page.getByLabel("Name").fill("New Trader");
	await page.getByLabel("Email").fill(email);
	await page.getByLabel("Password", { exact: true }).fill(SEED_PASSWORD);
	await page.getByRole("button", { name: "Create account" }).click();

	await expect(page).toHaveURL(/\/home/);
	await page.reload();
	await expect(page.getByRole("heading", { name: "Home" })).toBeVisible();
});

test("the sign-in page sends a signed-in visitor to the app", async ({
	page,
}) => {
	await signIn(page, SeedUser.Alice);
	await open(page, "/sign-in?next=%2Ftrades");
	await expect(page.getByRole("heading", { name: "Trades" })).toBeVisible();
	await open(page, "/sign-up");
	await expect(page.getByRole("heading", { name: "Home" })).toBeVisible();
});

const OUTSIDE = [
	"https://example.com/",
	"//example.com",
	"/\\example.com",
	"/\t/example.com",
	"%2F%2Fexample.com",
	"/%2Fexample.com",
	"/%5Cexample.com",
	"javascript:alert(1)",
];

test("Google gets the asked page, and Home for an address outside the app", async ({
	page,
	baseURL,
}) => {
	const { origin } = new URL(baseURL ?? "");
	const asked: string[] = [];
	await page.route("**/api/auth/sign-in/social", async (route) => {
		asked.push(route.request().postDataJSON().callbackURL);
		await route.fulfill({ status: 500, json: { message: "No Google here" } });
	});
	for (const next of ["/trades?symbol=AAPL", ...OUTSIDE]) {
		await open(page, `/sign-in?next=${encodeURIComponent(next)}`);
		await page.getByRole("button", { name: "Sign in with Google" }).click();
		await expect(page.getByText("No Google here")).toBeVisible();
	}
	expect(asked).toEqual([
		`${origin}/trades?symbol=AAPL`,
		...OUTSIDE.map(() => "/home"),
	]);
});

for (const next of OUTSIDE)
	test(`sign-in with next=${JSON.stringify(next)} opens Home`, async ({
		page,
		baseURL,
	}) => {
		await open(page, `/sign-in?next=${encodeURIComponent(next)}`);
		await signInWithForm(page);

		await expect(page.getByRole("heading", { name: "Home" })).toBeVisible();
		expect(new URL(page.url()).origin).toBe(new URL(baseURL ?? "").origin);
	});

test("a wrong password shows an error and does not sign in", async ({
	page,
}) => {
	await open(page, "/sign-in");
	await page.getByLabel("Email").fill(SeedUser.Alice);
	await page.getByLabel("Password", { exact: true }).fill("not-the-password");
	await page.getByRole("button", { name: "Sign in", exact: true }).click();

	await expect(page.getByText(/invalid email or password/i)).toBeVisible();
	await open(page, "/trades");
	await expect(page).toHaveURL(/\/sign-in\?next=%2Ftrades/);
});

test("a user cannot open another user's trade", async ({
	page,
	browser,
	extraHTTPHeaders,
}, testInfo) => {
	await signIn(page, SeedUser.Alice);
	await open(page, "/trades?period=all");
	await openTradePage(page, tradeRow(page, "AAPL").first());
	await expect(page.getByRole("heading", { name: "AAPL" })).toBeVisible();

	const bobContext = await browser.newContext({
		baseURL: testInfo.project.use.baseURL,
		extraHTTPHeaders,
	});
	const bob = await bobContext.newPage();
	await signIn(bob, SeedUser.Bob);
	await open(bob, page.url());

	await expect(bob.getByText("This trade is not here")).toBeVisible();
	await expect(bob.getByRole("heading", { name: "AAPL" })).toHaveCount(0);
	await bobContext.close();
});

const DRAFT_PREFIXES = [
	"jottrade.trade-draft.v1:",
	"jottrade.review-draft.v1:",
];

test("sign-out deletes the user's drafts, and the next user sees none", async ({
	page,
}) => {
	await signIn(page, SeedUser.Alice);
	await open(page, "/trades");
	await page.getByRole("button", { name: "Log trade" }).click();
	const form = page.getByRole("dialog", { name: "Log trade" });
	await form.getByRole("textbox", { name: "Symbol" }).fill("E2ESHARED");
	await form.getByRole("button", { name: "Keep as draft" }).click();
	const draftKeys = () =>
		page.evaluate(
			(prefixes) =>
				Object.keys(localStorage).filter((key) =>
					prefixes.some((prefix) => key.startsWith(prefix)),
				),
			DRAFT_PREFIXES,
		);
	await expect.poll(draftKeys).toHaveLength(1);
	const [aliceKey] = await draftKeys();

	await page.getByRole("button", { name: /Main USD/ }).click();
	await page.getByRole("menuitem", { name: "Sign out" }).click();
	const confirm = page.getByRole("alertdialog", {
		name: "Delete drafts and sign out?",
	});
	await expect(confirm).toContainText(
		"1 draft on this device is not in your journal.",
	);
	await expect(confirm.getByRole("button", { name: "Cancel" })).toBeFocused();
	await confirm
		.getByRole("button", { name: "Delete drafts and sign out" })
		.click();
	await expect(page).toHaveURL(/\/sign-in$/);
	expect(await draftKeys()).toEqual([]);

	await signIn(page, SeedUser.Bob);
	await open(page, "/trades");
	await expect(page.getByRole("button", { name: /^Log trade/ })).toHaveText(
		"Log trade",
	);
	expect(
		await page.evaluate((key) => localStorage.getItem(key), aliceKey),
	).toBeNull();
});

test.describe("sign-out on a phone", () => {
	test.use({ viewport: { width: 375, height: 812 } });

	test("Cancel keeps the draft and the session", async ({ page }) => {
		await signIn(page, SeedUser.Sam);
		await open(page, "/trades");
		const logTrade = page.getByRole("button", { name: /^Log trade/ });
		await logTrade.click();
		const form = page.getByRole("dialog", { name: "Log trade" });
		await form.getByRole("textbox", { name: "Symbol" }).fill("E2EPHONE");
		await form.getByRole("button", { name: "Keep as draft" }).click();
		await expect(logTrade).toHaveAccessibleName("Log trade Draft");

		await page.getByRole("button", { name: /Sam Main/ }).click();
		await page.getByRole("menuitem", { name: "Sign out" }).click();
		const confirm = page.getByRole("alertdialog", {
			name: "Delete drafts and sign out?",
		});
		const cancel = confirm.getByRole("button", { name: "Cancel" });
		await expect(cancel).toBeFocused();
		await page.keyboard.press("Enter");

		await expect(confirm).toBeHidden();
		await expect(page).toHaveURL(/\/trades(\?|$)/);
		await expect(logTrade).toHaveAccessibleName("Log trade Draft");
	});
});

const NOTE_SYMBOL = "E2ENOTE";

test("offline notes save on reconnect, and a newer edit gives a conflict", async ({
	page,
	context,
	browser,
	extraHTTPHeaders,
}, testInfo) => {
	await signIn(page, SeedUser.Erin);
	await open(page, "/trades?period=all");
	await page.getByRole("button", { name: /^Log trade/ }).click();
	const form = page.getByRole("dialog", { name: "Log trade" });
	await form.getByRole("textbox", { name: "Symbol" }).fill(NOTE_SYMBOL);
	await fillOpened(form, "2026-09-03T08:00");
	await form.getByLabel("Entry", { exact: true }).fill("10");
	await form.getByLabel(/^Size,/).fill("1");
	await form.getByRole("button", { name: /^Log (trade|anyway)/ }).click();
	await expect(form).toBeHidden();
	await openTradePage(page, tradeRow(page, NOTE_SYMBOL));
	await expect(page.getByRole("heading", { name: NOTE_SYMBOL })).toBeVisible();
	const tradeUrl = page.url();
	const notes = page.getByRole("textbox", { name: "Your note" });

	await context.setOffline(true);
	await notes.fill("Written offline.");
	await expect(
		page.getByText("Offline. Saved on this device only."),
	).toBeVisible();
	await context.setOffline(false);
	await expect(page.getByText("Saved", { exact: true })).toBeVisible();
	await page.reload();
	await expect(notes).toHaveValue("Written offline.");

	await context.setOffline(true);
	await notes.fill("Second offline edit.");
	await expect(
		page.getByText("Offline. Saved on this device only."),
	).toBeVisible();

	const phoneContext = await browser.newContext({
		baseURL: testInfo.project.use.baseURL,
		extraHTTPHeaders,
	});
	const phone = await phoneContext.newPage();
	await signIn(phone, SeedUser.Erin);
	await open(phone, tradeUrl);
	const phoneNotes = phone.getByRole("textbox", { name: "Your note" });
	await expect(phoneNotes).toHaveValue("Written offline.");
	await phoneNotes.fill("Edited on the phone.");
	await expect(phone.getByText("Saved", { exact: true })).toBeVisible();

	await context.setOffline(false);
	await expect(page.getByText(/Changed elsewhere/)).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Keep my draft" }),
	).toBeVisible();
	await expect(notes).toHaveValue("Second offline edit.");
	await phone.reload();
	await expect(phoneNotes).toHaveValue("Edited on the phone.");
	await phoneContext.close();

	await page.getByRole("button", { name: "Use server text" }).click();
	await page.getByRole("button", { name: "Delete trade" }).click();
	await page
		.getByRole("alertdialog", { name: "Delete trade?" })
		.getByRole("button", { name: "Delete permanently" })
		.click();
	await expect(page).toHaveURL(/\/trades(\?|$)/);
});
