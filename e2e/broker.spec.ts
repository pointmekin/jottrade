import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import {
	FAKE_BINANCE_KEY,
	FAKE_BINANCE_SECRET,
} from "../scripts/verify/fake-binance";
import { FAKE_API_KEY, FAKE_PRIVATE_KEY } from "../scripts/verify/fake-exness";
import {
	expect,
	open,
	openTradePage,
	SEED_PASSWORD,
	test,
	tradeRow,
} from "./support";

// scripts/verify/run.ts starts the fake Exness API with this account.
const EXNESS_ACCOUNT = "70000001";
const HOUR_MS = 60 * 60 * 1000;

/** A new user, because a connection changes the accounts and the journal. */
async function signUp(page: Page) {
	const response = await page.request.post("/api/auth/sign-up/email", {
		data: {
			name: "Broker Fixture",
			email: `broker-${randomUUID()}@jottrade.test`,
			password: SEED_PASSWORD,
		},
	});
	expect(response.ok()).toBe(true);
}

async function connect(
	page: Page,
	privateKey = FAKE_PRIVATE_KEY,
	target?: string,
) {
	await page.getByRole("button", { name: "Connect Exness" }).click();
	const dialog = page.getByRole("dialog", { name: "Connect Exness" });
	await dialog.getByLabel("Exness account number").fill(EXNESS_ACCOUNT);
	await dialog.getByLabel("API key").fill(FAKE_API_KEY);
	await dialog.getByLabel("Private signing key").fill(privateKey);
	if (target) {
		await dialog.getByRole("combobox", { name: "Save trades to" }).click();
		await page.getByRole("option", { name: new RegExp(target) }).click();
	}
	await dialog.getByRole("button", { name: "Connect and sync" }).click();
	return dialog;
}

test("a user connects Exness, sees the synced trades, and disconnects", async ({
	page,
}) => {
	await signUp(page);
	await open(page, "/settings/brokers");
	const dialog = await connect(page);
	await expect(dialog).toBeHidden();
	await expect(
		page.getByText("Synced 3 trades and 1 account entry."),
	).toBeVisible();

	const section = page.getByRole("region", { name: "Brokers" });
	const details = section.getByRole("button", {
		name: "Balance check and recent syncs",
	});
	await expect(section.getByText(/^Synced \w{3} \d+/)).toBeVisible();
	await details.click();
	await expect(
		section.getByText("Balance", { exact: true }).locator(".."),
	).toContainText("$1,042.50");
	await expect(
		section.getByText("The journal matches the Exness balance."),
	).toBeVisible();
	await section.getByRole("button", { name: "Sync now" }).click();
	await expect(page.getByText("Already up to date")).toBeVisible();
	await section.getByRole("link", { name: /3 trades$/ }).click();
	await expect(page).toHaveURL(/\/settings\/data\?batch=/);
	await expect(page.getByText("Imported into Fake Standard")).toBeVisible();

	await open(page, "/trades");
	await expect(page.getByRole("link", { name: /EURUSD/ })).toHaveCount(2);
	await expect(page.getByRole("link", { name: /XAUUSD/ })).toHaveCount(1);
	await expect(page.getByRole("region", { name: "Exness sync" })).toContainText(
		"Synced with Exness",
	);

	await open(page, "/trades?status=CLOSED");
	await openTradePage(page, tradeRow(page, "EURUSD"));
	const chart = page.getByRole("region", { name: "Price chart of EURUSD" });
	await expect(chart).toHaveAccessibleName(
		"Price chart of EURUSD. Exness, 3-minute candles, bid price",
	);
	const candle = chart.getByRole("slider", { name: "Candle" });
	await candle.press("Home");
	await expect(candle).toHaveAttribute("aria-valuenow", "1");
	await expect(candle).toHaveAttribute("aria-valuetext", /Open 1\.09/);
	await expect(page.getByText(/reached your target within/)).toBeVisible();
	await page.getByRole("button", { name: "Show as text" }).click();
	await expect(page.getByText("Price in that time")).toBeVisible();
	await page.getByRole("button", { name: "4 more" }).click();
	const mistake = page.getByRole("button", { name: "Early exit", exact: true });
	await expect(mistake).toHaveAttribute("aria-pressed", "false");
	await page.getByRole("button", { name: "Mark as early exit" }).click();
	await expect(mistake).toHaveAttribute("aria-pressed", "true");
	await page.getByRole("button", { name: "Undo" }).click();
	await expect(mistake).toHaveAttribute("aria-pressed", "false");

	const views = page.getByRole("radiogroup", { name: "Chart" });
	const saved = page.waitForResponse(
		(response) => response.request().method() === "POST" && response.ok(),
	);
	await views.getByText("TradingView").click();
	await expect(chart.locator("canvas").first()).toBeVisible();
	await candle.press("Home");
	await expect(candle).toHaveAttribute("aria-valuenow", "1");
	await saved;
	await page.reload();
	await expect(views.getByRole("radio", { name: "TradingView" })).toBeChecked();
	await expect(chart.locator("canvas").first()).toBeVisible();

	await open(page, "/trades?status=OPEN");
	await openTradePage(page, tradeRow(page, "EURUSD"));
	const position = page.getByRole("region", { name: "Open position" });
	await expect(position).toContainText("+$20.00");
	await expect(position).toContainText("Price 1.103");
	await expect(position).toContainText("JotTrade calculates this result");

	await open(page, "/settings/brokers");
	await section
		.getByRole("button", { name: "More actions for Fake Standard" })
		.click();
	await page.getByRole("menuitem", { name: "Disconnect" }).click();
	await page
		.getByRole("alertdialog")
		.getByRole("button", { name: "Disconnect" })
		.click();
	await expect(section.getByText("No broker is connected.")).toBeVisible();
	await open(page, "/trades");
	await expect(page.getByRole("link", { name: /EURUSD/ })).toHaveCount(2);
});

test("a wrong private key says what to fix and saves nothing", async ({
	page,
}) => {
	await signUp(page);
	await open(page, "/settings/brokers");
	const dialog = await connect(page, "ab".repeat(64));
	await expect(dialog.getByRole("alert")).toContainText(
		"The private key does not match the API key.",
	);
	await dialog.getByRole("button", { name: "Cancel" }).click();
	await expect(page.getByText("No broker is connected.")).toBeVisible();
});

test("a synced deposit that is already in the journal waits for a decision", async ({
	page,
}) => {
	await signUp(page);
	await open(page, "/settings/accounts?entries=funding");
	await page.getByLabel("Amount (USD)").fill("1000");
	await page
		.getByLabel("Date and time")
		.fill(new Date(Date.now() - 96 * HOUR_MS).toISOString().slice(0, 16));
	await page.getByRole("button", { name: "Add", exact: true }).click();
	await expect(page.getByText("Account entry added")).toBeVisible();

	await open(page, "/settings/brokers");
	const dialog = await connect(page, FAKE_PRIVATE_KEY, "Main account");
	await expect(dialog).toBeHidden();
	const section = page.getByRole("region", { name: "Brokers" });
	await expect(section).toContainText("1 record needs your decision.");
	await section
		.getByRole("button", { name: "Balance check and recent syncs" })
		.click();
	await expect(section).toContainText(
		"The journal matches the Exness balance.",
	);
	await expect(section.getByRole("link", { name: /trade/ })).toBeVisible();
	await expect(
		section.getByRole("link", { name: /account entr/ }),
		"a record that waits for a decision is not a sync that changed the account",
	).toHaveCount(0);

	await section.getByRole("button", { name: "Review" }).click();
	const review = page.getByRole("dialog", { name: "Review synced records" });
	await review
		.getByRole("combobox", { name: /Decision for record/ })
		.selectOption({ label: "Explicitly exclude this record" });
	await review.getByRole("button", { name: "Apply import" }).click();
	await expect(review).toBeHidden();
	await expect(section).not.toContainText("your decision");
	await expect(section).toContainText(
		"The journal matches the Exness balance.",
	);
});

test("a user connects Binance and sees each position as one trade", async ({
	page,
}) => {
	await signUp(page);
	await open(page, "/settings/brokers");
	await page.getByRole("button", { name: "Connect Binance" }).click();
	const dialog = page.getByRole("dialog", { name: "Connect Binance" });
	await expect(dialog.getByLabel("Exness account number")).toHaveCount(0);
	await dialog.getByLabel("API key").fill(FAKE_BINANCE_KEY);
	await dialog.getByLabel("Secret key").fill("wrong");
	await dialog.getByRole("button", { name: "Connect and sync" }).click();
	await expect(dialog).toContainText(
		"Enter the secret key that Binance showed",
	);
	await dialog.getByLabel("Secret key").fill(FAKE_BINANCE_SECRET);
	await dialog.getByRole("button", { name: "Connect and sync" }).click();
	await expect(dialog).toBeHidden();
	await expect(
		page.getByText("Synced 3 trades and 1 account entry."),
	).toBeVisible();

	const section = page.getByRole("region", { name: "Brokers" });
	await expect(section).toContainText("Binance FakeAlias");
	await section
		.getByRole("button", { name: "Balance check and recent syncs" })
		.click();
	await expect(section).toContainText(
		"The journal matches the Binance balance.",
	);

	await open(page, "/trades");
	await expect(page.getByRole("link", { name: /BTCUSDT/ })).toHaveCount(1);
	await expect(page.getByRole("link", { name: /ETHUSDT/ })).toHaveCount(2);
	await expect(
		page.getByRole("region", { name: "Binance sync" }),
	).toContainText("Synced with Binance");

	await openTradePage(page, tradeRow(page, "BTCUSDT"));
	await expect(
		page.getByRole("region", {
			name: "Price chart of BTCUSDT. Binance, 15-minute candles, last price",
		}),
	).toBeVisible();

	await open(page, "/trades?status=OPEN");
	await openTradePage(page, tradeRow(page, "ETHUSDT"));
	const position = page.getByRole("region", { name: "Open position" });
	await expect(position).toContainText("+$25.25");
	await expect(position).toContainText("Price 3,150.50");
	await position.getByRole("button", { name: "Sync now" }).click();
	await expect(page.getByText("Already up to date")).toBeVisible();
	await expect(position).toContainText("+$25.25");
});
