import { expect, open, SeedUser, signIn, test } from "./support";

const PAGES = [
	["Accounts", "accounts"],
	["Brokers", "brokers"],
	["Trading rules", "rules"],
	["Trading sessions", "sessions"],
	["Saved symbols", "symbols"],
	["Tags and mistakes", "tags"],
	["Reviews", "reviews"],
	["Appearance", "appearance"],
	["Your data", "data"],
	["Profile and security", "security"],
] as const;

test("each settings page has its own address in the side menu", async ({
	page,
}) => {
	await signIn(page, SeedUser.Sam);
	await open(page, "/settings");
	await expect(page).toHaveURL(/\/settings\/accounts$/);
	const menu = page.getByRole("navigation", { name: "Settings" });
	for (const [title, slug] of PAGES) {
		await menu.getByRole("link", { name: title }).click();
		await expect(page).toHaveURL(new RegExp(`/settings/${slug}$`));
		await expect(page.getByRole("region", { name: title })).toBeVisible();
	}
	await open(page, "/settings#rules");
	await expect(page).toHaveURL(/\/settings\/rules$/);
});

test("on a phone the menu is a list, and each page has a way back", async ({
	page,
}) => {
	await page.setViewportSize({ width: 320, height: 700 });
	await signIn(page, SeedUser.Sam);
	await open(page, "/settings");
	const menu = page.getByRole("navigation", { name: "Settings" });
	for (const [title, slug] of PAGES) {
		await menu.getByRole("link", { name: title }).click();
		await expect(page).toHaveURL(new RegExp(`/settings/${slug}$`));
		await expect(
			page.getByRole("heading", { name: title, level: 1 }),
		).toBeVisible();
		await expect(menu).toBeHidden();
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth - window.innerWidth,
			),
		).toBe(0);
		await page.getByRole("link", { name: "Back to Settings" }).click();
		await expect(page).toHaveURL(/\/settings$/);
	}
});

test("the old profile address opens Profile and security, and needs a session", async ({
	page,
}) => {
	await open(page, "/profile");
	await expect(page).toHaveURL(/\/sign-in\?next=%2Fsettings%2Fsecurity/);
	await signIn(page, SeedUser.Sam);
	await open(page, "/profile?from=mail");
	await expect(page).toHaveURL(/\/settings\/security\?from=mail$/);
	await expect(
		page.getByRole("region", { name: "Profile and security" }),
	).toContainText(SeedUser.Sam);
});

test("the old funding address opens the entries of the active account, and another account keeps its own currency", async ({
	page,
}) => {
	await signIn(page, SeedUser.Alice);
	await open(page, "/journal?view=funding");
	await expect(page).toHaveURL(/\/settings\/accounts\?entries=funding$/);
	const main = page.getByRole("button", { name: /adjustments of Main USD$/ });
	const euro = page.getByRole("button", { name: /adjustments of EUR Swing$/ });
	const funding = page.getByRole("region", {
		name: "Deposits and withdrawals",
	});
	await expect(main).toHaveAttribute("aria-expanded", "true");
	await expect(funding.getByLabel("Amount (USD)")).toBeVisible();

	await euro.click();
	await expect(main).toHaveAttribute("aria-expanded", "false");
	await expect(funding).toHaveCount(1);
	await expect(funding.getByLabel("Amount (EUR)")).toBeVisible();
	await expect(funding.getByRole("listitem").first()).toContainText("€");

	// A screen this low shows one account at a time.
	await page.setViewportSize({ width: 1280, height: 300 });
	const views = page.getByRole("radiogroup", { name: "Entries of EUR Swing" });
	await views.evaluate((element) => element.scrollIntoView());
	await views.getByText("Adjustments").click();
	await expect(page).toHaveURL(/entries=adjustments/);
	await expect(views, "a new view keeps the scroll position").toBeInViewport();
	const address = page.url();

	await page
		.getByRole("navigation", { name: "Settings" })
		.getByRole("link", { name: "Appearance" })
		.click();
	await expect(page).toHaveURL(/\/settings\/appearance$/);
	await page.goBack();
	await expect(euro).toHaveAttribute("aria-expanded", "true");
	await expect(
		page.getByRole("listitem").filter({ has: euro }),
		"Back returns to the open account",
	).toBeInViewport();

	await open(page, "/settings/appearance");
	await open(page, address);
	await expect(euro, "an open account comes into view").toBeInViewport();
});
