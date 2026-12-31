import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import {
	type Browser,
	chromium,
	type Locator,
	type Page,
} from "@playwright/test";
import { type Instance, sessionFile } from "./instance";
import {
	type Frame,
	type Step,
	type Target,
	VIEWPORT_SIZE,
	Viewport,
} from "./shots";

const STEP_TIMEOUT_MS = 10_000;
const PARALLEL_PAGES = 3;
export const PIXEL_SCALE = 2;

/** `problems` fail a shot. The picture is still there, to see what went wrong. */
export type Capture = { id: string; file: string; problems: string[] };

function find(scope: Page | Locator, target: Target): Locator {
	const { role, name, label, text, css, exact, within } = target;
	const parent = within ? find(scope, within) : scope;
	if (role)
		return parent.getByRole(role as Parameters<Page["getByRole"]>[0], {
			name,
			exact,
		});
	if (label) return parent.getByLabel(label, { exact });
	if (text) return parent.getByText(text, { exact });
	return parent.locator(css ?? "");
}

async function runStep(page: Page, step: Step) {
	const at = (target: Target) => find(page, target);
	if ("click" in step) return at(step.click).click();
	if ("hover" in step) return at(step.hover).hover();
	if ("fill" in step) return at(step.fill).fill(step.value);
	if ("choose" in step)
		return at(step.choose).selectOption({ label: step.option });
	if ("upload" in step) return at(step.upload).setInputFiles(step.file);
	if ("press" in step) return page.keyboard.press(step.press);
	if ("see" in step) return at(step.see).first().waitFor();
	return at(step.gone).first().waitFor({ state: "hidden" });
}

async function settle(page: Page) {
	await page
		// eslint-disable-next-line sonarjs/no-networkidle-wait -- a picture of any page has no single element to wait for. A page that stays busy goes on after the limit.
		.waitForLoadState("networkidle", { timeout: STEP_TIMEOUT_MS })
		.catch(() => undefined);
	// Spinners and skeletons: the data of the page is not there yet.
	await page.waitForFunction(
		() =>
			![
				...document.querySelectorAll(
					'[role="status"][aria-label="Loading"], [data-slot="skeleton"], [aria-busy="true"]',
				),
			].some((element) => element.checkVisibility()),
	);
	await page.evaluate(() => document.fonts.ready);
	await page.waitForFunction(() =>
		document
			.getAnimations()
			.every(
				(animation) =>
					animation.playState !== "running" ||
					animation.effect?.getTiming().iterations === Number.POSITIVE_INFINITY,
			),
	);
}

function watch(page: Page) {
	const problems: string[] = [];
	page.on("pageerror", (error) =>
		problems.push(`page error: ${error.message}`),
	);
	page.on("response", (response) => {
		if (response.status() >= 500)
			problems.push(
				`${response.status()} from ${new URL(response.url()).pathname}`,
			);
	});
	return problems;
}

async function pageProblems(page: Page, frame: Frame) {
	const problems: string[] = [];
	const path = new URL(page.url()).pathname;
	if (path === "/sign-in" && !frame.path.startsWith("/sign-in"))
		problems.push("the app asked for a sign-in");
	const extra = await page.evaluate(
		() =>
			document.documentElement.scrollWidth -
			document.documentElement.clientWidth,
	);
	if (extra > 0) problems.push(`the page scrolls sideways by ${extra} px`);
	return problems;
}

/** What the page offers, so a failed step can name the right control on the next try. */
async function describePage(page: Page) {
	const snapshot = await page
		.locator("body")
		.ariaSnapshot()
		.catch(() => "");
	return `page ${page.url()}\n${snapshot.split("\n").slice(0, 60).join("\n")}`;
}

function sessionOf(instance: Instance, user: string | null) {
	if (user === null) return undefined;
	const file = sessionFile(instance, user);
	if (!existsSync(file))
		throw new Error(
			`No session for "${user}". Use a seed user, or add the scenario that makes this user.`,
		);
	return file;
}

type Job = { frame: Frame; steps: Step[]; file: string };

async function captureFrame(
	browser: Browser,
	instance: Instance,
	{ frame, steps, file }: Job,
	now: Date,
): Promise<Capture> {
	const isPhone = frame.viewport === Viewport.Phone;
	const context = await browser.newContext({
		baseURL: instance.url,
		viewport: VIEWPORT_SIZE[frame.viewport],
		deviceScaleFactor: PIXEL_SCALE,
		isMobile: isPhone,
		hasTouch: isPhone,
		reducedMotion: "reduce",
		colorScheme: frame.theme,
		timezoneId: "UTC",
		locale: "en-US",
		storageState: sessionOf(instance, frame.user),
	});
	context.setDefaultTimeout(STEP_TIMEOUT_MS);
	await context.addInitScript(
		(theme) => localStorage.setItem("vite-ui-theme", theme),
		frame.theme,
	);
	// Both sides of a comparison show the same day and time. Timers still run.
	await context.clock.setFixedTime(now);
	const page = await context.newPage();
	const problems = watch(page);
	try {
		await page.goto(frame.path, { waitUntil: "load" });
		await settle(page);
		for (const step of steps) {
			await runStep(page, step).catch(async (error: Error) => {
				throw new Error(
					`step ${JSON.stringify(step)} failed: ${error.message.split("\n")[0]}\n${await describePage(page)}`,
				);
			});
		}
		await settle(page);
		problems.push(...(await pageProblems(page, frame)));
	} catch (error) {
		problems.push(error instanceof Error ? error.message : String(error));
	}
	await page.screenshot({ path: file, fullPage: frame.fullPage });
	await context.close();
	return { id: frame.id, file, problems };
}

/** A copy of at most 1000 px, which is cheap to look at. macOS only. */
function shrink(file: string) {
	spawnSync(
		"/usr/bin/sips",
		["-Z", "1000", file, "--out", file.replace(/\.png$/, ".preview.png")],
		{ stdio: "ignore" },
	);
}

export async function capture(
	instance: Instance,
	jobs: Job[],
	now = new Date(),
): Promise<Capture[]> {
	const browser = await chromium.launch({ channel: "chromium" });
	const results: Capture[] = [];
	const queue = [...jobs];
	const work = async () => {
		for (let job = queue.shift(); job; job = queue.shift()) {
			mkdirSync(join(job.file, ".."), { recursive: true });
			results.push(await captureFrame(browser, instance, job, now));
			shrink(job.file);
		}
	};
	try {
		await Promise.all(Array.from({ length: PARALLEL_PAGES }, work));
	} finally {
		await browser.close();
	}
	return results.sort((a, b) => a.id.localeCompare(b.id, "en"));
}
