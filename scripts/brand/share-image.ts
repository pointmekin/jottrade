// Draws the picture that a link to the landing page shows in a chat: `npm run share-image`.
// It needs Chromium: npx playwright install chromium.
import { readFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import { MARK_COLORS, tabIconSvg } from "../../src/lib/brand-mark";
import { SHARE_IMAGE } from "../../src/lib/landing-head";

const { width, height, path } = SHARE_IMAGE;
const { ground, ink, pen } = MARK_COLORS.dark;
const font = readFileSync(
	"node_modules/@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2",
).toString("base64");

const html = `<style>
@font-face { font-family: Sans; font-weight: 400 700; src: url(data:font/woff2;base64,${font}); }
body { margin: 0; box-sizing: border-box; width: ${width}px; height: ${height}px; padding: 72px 80px; display: flex; flex-direction: column; justify-content: space-between; background: ${ground}; color: ${ink}; font: 600 40px Sans; }
.name { display: flex; align-items: center; gap: 16px; }
.name svg { width: 52px; height: 52px; }
h1 { margin: 0 0 24px; font-size: 116px; line-height: 1; font-weight: 500; letter-spacing: -0.045em; }
.why { position: relative; display: inline-block; color: ${pen}; }
.why svg { position: absolute; left: 0; top: 94%; width: 100%; height: 0.24em; overflow: visible; }
</style>
<div class="name">${tabIconSvg()}JotTrade</div>
<h1>See which<br>trading mistakes<br><span class="why">cost you money.<svg viewBox="0 0 300 24" preserveAspectRatio="none"><path d="M4 15C52 7 118 5 172 8c44 2 84 3 122 1-52 1-104 5-150 12" fill="none" stroke="${pen}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg></span></h1>`;

const browser = await chromium.launch({ channel: "chromium" });
const page = await browser.newPage({ viewport: { width, height } });
await page.setContent(html);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: `public/${path}` });
await browser.close();
