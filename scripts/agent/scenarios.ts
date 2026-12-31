import { chromium, expect, type Page } from "@playwright/test";
import { FAKE_API_KEY, FAKE_PRIVATE_KEY } from "../verify/fake-exness";
import { type Instance, sessionFile } from "./instance";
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

export const SCENARIOS: Record<string, Scenario> = {
	broker: {
		about:
			"A user with a synced Exness account: closed trades and an open one.",
		user: "broker",
		prepare: connectExness,
	},
	"open-today": {
		about: "A user with one trade, opened today. The seed trades are older.",
		user: "open-today",
		prepare: logTradeOfToday,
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
