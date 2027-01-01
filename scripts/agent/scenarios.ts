import { chromium, expect, type Page } from "@playwright/test";
import { FAKE_API_KEY, FAKE_PRIVATE_KEY } from "../verify/fake-exness";
import { type Instance, sessionFile } from "./instance";
import { keepPromises } from "./promises";
import { hasSession, saveSession } from "./sessions";

type Scenario = {
	about: string;
	/** The new user of the scenario. A shot names it in `user`. */
	user: string;
	prepare: (page: Page) => Promise<void>;
};

async function connectExness(page: Page) {
	await page.goto("/settings/brokers");
	await page.getByRole("button", { name: "Connect Exness" }).click();
	const dialog = page.getByRole("dialog", { name: "Connect Exness" });
	await dialog.getByLabel("Exness account number").fill("70000001");
	await dialog.getByLabel("API key").fill(FAKE_API_KEY);
	await dialog.getByLabel("Private signing key").fill(FAKE_PRIVATE_KEY);
	await dialog.getByRole("button", { name: "Connect and sync" }).click();
	await expect(dialog).toBeHidden();
}

/** A base commit from before #244 has no archive. */
async function archiveExness(page: Page) {
	await connectExness(page);
	await page.goto("/settings/accounts");
	await expect(page.getByRole("button", { name: /^Edit/ })).toHaveCount(2);
	const more = page.getByRole("button", { name: /^More actions for/ });
	if (!(await more.count())) return;
	await more.last().click();
	await page.getByRole("menuitem", { name: "Archive" }).click();
	const dialog = page.getByRole("alertdialog");
	await dialog.getByRole("button", { name: "Archive" }).click();
	await expect(dialog).toBeHidden();
}

async function logTradeOfToday(page: Page) {
	const today = new Date().toISOString().slice(0, 10);
	await page.goto("/trades");
	await page.getByRole("button", { name: "Log trade" }).click();
	const form = page.getByRole("dialog", { name: "Log trade" });
	await form.getByRole("textbox", { name: "Symbol" }).fill("AAPL");
	await form.getByRole("button", { name: "Choose another day" }).click();
	await form.getByLabel("Opened", { exact: true }).fill(`${today}T00:00`);
	await form.getByLabel("Entry", { exact: true }).fill("100");
	await form.getByLabel(/^Size,/).fill("10");
	await form.getByRole("button", { name: /^Log (trade|anyway)/ }).click();
	await expect(form).toBeHidden();
}

/** Invented broker rows: a long, a second entry below it, and a long after both closed. */
const LOSING_ADD_CSV = `ticket,opening_time_utc,closing_time_utc,type,lots,original_position_size,symbol,opening_price,closing_price,stop_loss,take_profit,commission,swap,profit,equity,margin_level,close_reason
910001,2026-09-07T08:00:00,2026-09-07T15:00:00,buy,0.02,0.02,EURUSDm,1.14600,1.14100,,,,,-10.00,,,user
910002,2026-09-07T10:30:00,2026-09-07T15:00:05,buy,0.02,0.02,EURUSDm,1.14300,1.14100,,,,,-4.00,,,user
910003,2026-09-08T09:00:00,2026-09-08T12:00:00,buy,0.02,0.02,EURUSDm,1.14000,1.14500,,,,,10.00,,,user
`;

async function importCsv(page: Page, csv: string) {
	await page.goto("/trades?period=all");
	await page.getByRole("button", { name: "Import", exact: true }).click();
	await page.getByRole("button", { name: "Other ways to import" }).click();
	const dialog = page.getByRole("dialog", { name: "Other ways to import" });
	await dialog.getByRole("checkbox", { name: /I confirm/ }).check();
	await dialog.locator('input[type="file"]').setInputFiles({
		name: "losing-add.csv",
		mimeType: "text/csv",
		buffer: Buffer.from(csv),
	});
	await dialog.getByRole("button", { name: "Apply import" }).click();
	await expect(dialog).toBeHidden();
}

type LoggedTrade = {
	symbol: string;
	stop: string;
	entry?: string;
	openedAt?: Date;
};

/** Without `openedAt`, the trade opens now. */
async function logTrade(
	page: Page,
	{ symbol, stop, entry = "100", openedAt }: LoggedTrade,
) {
	await page.goto("/trades");
	await page.getByRole("button", { name: "Log trade" }).click();
	const form = page.getByRole("dialog", { name: "Log trade" });
	await form.getByRole("textbox", { name: "Symbol" }).fill(symbol);
	if (openedAt) {
		await form.getByRole("button", { name: "Choose another day" }).click();
		await form
			.getByLabel("Opened", { exact: true })
			.fill(openedAt.toISOString().slice(0, 16));
	}
	await form.getByLabel("Entry", { exact: true }).fill(entry);
	await form.getByLabel(/^Size,/).fill("10");
	await form.getByLabel("Stop", { exact: true }).fill(stop);
	await form.getByRole("button", { name: /^Log (trade|anyway)/ }).click();
	await expect(form).toBeHidden();
}

/** The rules start now, so the invented file has a trade of this minute. */
async function importTradeNow(page: Page) {
	const at = (seconds: number) =>
		new Date(Date.now() + seconds * 1000).toISOString().slice(0, 19);
	await importCsv(
		page,
		`${LOSING_ADD_CSV.split("\n")[0]}
920001,${at(0)},${at(1)},buy,0.02,0.02,EURUSDm,1.14600,1.14700,,,,,2.00,,,user
`,
	);
}

/** Starts the rules now. A base commit can be older than a rule, so each new one is optional. */
async function startRules(page: Page, chooseNew: () => Promise<void>) {
	await page.goto("/settings/reviews");
	await page.getByLabel("IANA timezone").fill("UTC");
	await page.getByRole("button", { name: "Save review preferences" }).click();
	await expect(page.getByText("Review preferences saved")).toBeVisible();
	await page.goto("/settings/rules");
	await page.getByLabel("Max trades per day").fill("5");
	await chooseNew();
	await page.getByRole("button", { name: "Save rules" }).click();
	await expect(page.getByText(/^Version 1 · since/)).toBeVisible();
}

async function setRules(page: Page) {
	await startRules(page, async () => {
		const stop = page.getByRole("checkbox", {
			name: "Every trade needs a stop",
		});
		if (await stop.count()) await stop.check();
	});
	await logTrade(page, { symbol: "AAPL", stop: "98" });
	await logTrade(page, { symbol: "TSLA", stop: "" });
	await importTradeNow(page);
}

/** TSLA gets two exits by hand, and the two rows of AUDUSD become one position. */
async function makePositions(page: Page) {
	await importCsv(
		page,
		`${LOSING_ADD_CSV.split("\n")[0]}
930001,2026-09-07T08:00:00,2026-09-07T10:00:00,buy,0.01,0.02,AUDUSDm,0.66000,0.66400,,,-0.05,,4.00,,,user
930002,2026-09-07T08:00:00,2026-09-07T12:00:00,buy,0.01,0.02,AUDUSDm,0.66000,0.66500,,,-0.05,,5.00,,,user
`,
	);
	await page.reload();
	await page.getByRole("button", { name: "Review groups" }).click();
	const groups = page.getByRole("dialog", { name: "Possible partial closes" });
	await groups.getByRole("button", { name: "Group", exact: true }).click();
	await expect(groups).toBeHidden();
	await logTrade(page, { symbol: "TSLA", stop: "98" });
	await page.getByRole("link", { name: /TSLA/ }).first().click();
	await page.getByRole("link", { name: "Open trade" }).click();
	for (const [quantity, price] of [
		["4", "101"],
		["6", "102"],
	]) {
		await page.getByRole("button", { name: "Close part" }).click();
		const form = page.getByRole("dialog", { name: "Close part" });
		await form.getByLabel(/^Quantity/).fill(quantity);
		await form.getByLabel("Price").fill(price);
		await form.getByLabel(/^Fee/).fill("3");
		await form.getByRole("button", { name: "Save fill" }).click();
		await expect(form).toBeHidden();
	}
}

async function addToLosingTrade(page: Page) {
	await startRules(page, async () => {
		const limit = page.getByLabel("Max open positions for one symbol and side");
		if (!(await limit.count())) return;
		await limit.fill("1");
		await page
			.getByRole("checkbox", { name: "No adds to a losing trade" })
			.check();
	});
	const openedAt = new Date(Date.now() - 2 * 60 * 60_000);
	await logTrade(page, { symbol: "AAPL", stop: "90", openedAt });
	await logTrade(page, { symbol: "AAPL", stop: "90", entry: "95" });
}

/** 8 wins of $300, 12 losses of $100, and 5 closes at the entry price that cost $7. */
async function importScratches(page: Page) {
	const profits = [...Array(4).fill("WLSLWL"), "S"].join("");
	const rows = [...profits].map((kind, index) => {
		const day = String(index + 1).padStart(2, "0");
		const isWin = kind === "W";
		const profit = { W: "300.00", L: "-100.00", S: "0.00" }[kind];
		const close = { W: "1.17600", L: "1.13600", S: "1.14600" }[kind];
		return `${940001 + index},2026-09-${day}T08:00:00,2026-09-${day}T${isWin ? "11" : "09"}:00:00,buy,0.1,0.1,EURUSDm,1.14600,${close},,,${kind === "S" ? "-7.00" : ""},,${profit},,,user`;
	});
	await importCsv(
		page,
		[LOSING_ADD_CSV.split("\n")[0], ...rows, ""].join("\n"),
	);
}

/** A base commit from before #240 has no such range. */
async function setBreakevenRange(page: Page) {
	await importScratches(page);
	await page.goto("/settings/accounts");
	await page.getByRole("button", { name: /^Edit/ }).first().click();
	const form = page.getByRole("dialog");
	await expect(form).toBeVisible();
	const group = form.getByText("Breakeven trades");
	if (!(await group.count())) return;
	await group.click();
	await form.getByLabel(/^Count as breakeven/).fill("5");
	await form.getByRole("button", { name: "Save changes" }).click();
	await expect(form).toBeHidden();
}

/**
 * A start of $50,000 and a limit of $2,000, with day ends of $51,000 and $50,400.
 * A base commit from before #249 has only a fixed limit.
 */
async function setTrailingLimit(page: Page) {
	await importCsv(
		page,
		`${LOSING_ADD_CSV.split("\n")[0]}
950001,2026-12-10T08:00:00,2026-12-10T11:00:00,buy,1,1,EURUSDm,1.14600,1.15600,,,,,1000.00,,,user
950002,2026-12-11T08:00:00,2026-12-11T09:00:00,buy,1,1,EURUSDm,1.14600,1.14000,,,,,-600.00,,,user
`,
	);
	await page.goto("/settings/accounts");
	await page.getByRole("button", { name: /^Edit/ }).first().click();
	const form = page.getByRole("dialog");
	await form.getByText("Prop challenge limits").click();
	await form.getByLabel("Starting balance").fill("50000");
	await form.getByLabel("Overall loss limit").fill("2000");
	const kind = form.getByLabel("The overall limit");
	if (await kind.count()) {
		await kind.selectOption({ label: "Moves up at the end of each day" });
		await form
			.getByLabel("Where it stops moving")
			.selectOption({ label: "At the starting balance" });
	}
	await form.getByRole("button", { name: "Save changes" }).click();
	await expect(form).toBeHidden();
}

/** Two prop accounts with fees and payouts. A base commit from before #217 has only the accounts. */
async function addPropEntries(page: Page) {
	const firms = [
		{
			name: "Challenge 50K",
			entries: [
				["Challenge fee", "300", "2026-09-01", "Phase 1"],
				["Reset", "99.50", "2026-09-20", "Second try"],
				["Refund", "300", "2026-11-02", "Fee back with the first payout"],
				["Payout", "1450", "2026-11-02", ""],
			],
		},
		{
			name: "Challenge 100K",
			entries: [["Challenge fee", "540", "2026-10-05", "Phase 1"]],
		},
	];
	await page.goto("/settings/accounts");
	for (const { name, entries } of firms) {
		await page.getByRole("button", { name: "Add account" }).click();
		const form = page.getByRole("dialog", { name: "New account" });
		await form.getByPlaceholder("Exness Standard").fill(name);
		await form.getByText("Prop challenge limits").click();
		await form.getByLabel("Starting balance").fill("50000");
		await form.getByLabel("Overall loss limit").fill("5000");
		await form.getByRole("button", { name: "Create account" }).click();
		await expect(form).toBeHidden();
		const line = page.getByRole("button", {
			name: `Fees and payouts of ${name}`,
		});
		const account = page
			.getByRole("listitem")
			.filter({ has: page.getByRole("heading", { name }) });
		await expect(account).toBeVisible();
		if (!(await line.count())) continue;
		await line.click();
		for (const [kind, amount, day, note] of entries) {
			await account.getByRole("combobox", { name: "Type" }).click();
			await page.getByRole("option", { name: kind }).click();
			await account.getByLabel("Amount").fill(amount);
			await account.getByLabel("Date").fill(day);
			await account.getByLabel("Note").fill(note);
			await account.getByRole("button", { name: "Add", exact: true }).click();
			await expect(account.getByLabel("Amount")).toHaveValue("");
		}
	}
}

export const SCENARIOS: Record<string, Scenario> = {
	broker: {
		about:
			"A user with a synced Exness account: closed trades and an open one.",
		user: "broker",
		prepare: connectExness,
	},
	archived: {
		about:
			"A user with two accounts. The one with the Exness trades is archived.",
		user: "archived",
		prepare: archiveExness,
	},
	"open-today": {
		about: "A user with one trade, opened today. The seed trades are older.",
		user: "open-today",
		prepare: logTradeOfToday,
	},
	"losing-add": {
		about:
			"A user with three closed trades. The second one added to the first.",
		user: "losing-add",
		prepare: (page) => importCsv(page, LOSING_ADD_CSV),
	},
	rules: {
		about:
			"A user with a required stop and 5 trades a day: a trade with a stop, one without, and an imported one.",
		user: "rules",
		prepare: setRules,
	},
	positions: {
		about:
			"A user with a closed position of three fills (TSLA) and a grouped Exness position (AUDUSD).",
		user: "positions",
		prepare: makePositions,
	},
	"open-positions": {
		about:
			"A user with 1 open position for each symbol and no adds to a losing trade: two open longs, and the second one breaks both rules.",
		user: "open-positions",
		prepare: addToLosingTrade,
	},
	scratches: {
		about:
			"A user with 25 closed trades: 8 wins of $300, 12 losses of $100 and 5 scratches that cost $7.",
		user: "scratches",
		prepare: importScratches,
	},
	breakeven: {
		about: "The trades of `scratches`, with a breakeven range of $5.",
		user: "breakeven",
		prepare: setBreakevenRange,
	},
	"trailing-limit": {
		about:
			"A prop account: a start of $50,000, a limit of $2,000 that moves up, and day ends of $51,000 and $50,400.",
		user: "trailing-limit",
		prepare: setTrailingLimit,
	},
	"prop-entries": {
		about:
			"Two prop accounts: one paid $399.50 and got $1,750.00, the other paid $540.00.",
		user: "prop-entries",
		prepare: addPropEntries,
	},
	promises: {
		about:
			"Seven finished days in December 2026, each with a promise: 3 of the last 5 answers are Kept it, and one day has no answer.",
		user: "promises",
		prepare: async (page) => {
			await importCsv(page, LOSING_ADD_CSV);
			await keepPromises(page);
		},
	},
};

/** Makes the user and the data one time for each database. */
export async function runScenario(instance: Instance, name: string) {
	const scenario = SCENARIOS[name];
	if (!scenario)
		throw new Error(
			`No scenario "${name}". Known: ${Object.keys(SCENARIOS).join(", ")}.`,
		);
	if (await hasSession(instance, scenario.user)) return;
	await saveSession(
		instance,
		{
			name: scenario.user,
			email: `${scenario.user}@jottrade.test`,
			address: `10.201.0.${Object.keys(SCENARIOS).indexOf(name) + 1}`,
		},
		true,
	);
	const browser = await chromium.launch({ channel: "chromium" });
	try {
		const page = await browser.newPage({
			baseURL: instance.url,
			storageState: sessionFile(instance, scenario.user),
			timezoneId: "UTC",
			locale: "en-US",
		});
		await scenario.prepare(page);
	} finally {
		await browser.close();
	}
}
