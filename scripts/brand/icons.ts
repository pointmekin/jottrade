// Draws the icon files in public/ from src/lib/brand-mark.ts: `npm run icons`.
// It needs Chromium: npx playwright install chromium.
import { writeFileSync } from "node:fs";
import { type Browser, chromium } from "@playwright/test";
import { faviconSvg, tileSvg } from "../../src/lib/brand-mark";

/** iOS and Android cut these themselves, so the tile fills the square. Android keeps only the middle 80%. */
const SQUARE = 0;
const ROUNDED = 0.2;

async function png(browser: Browser, svg: string, size: number) {
	const page = await browser.newPage({
		viewport: { width: size, height: size },
	});
	await page.setContent(
		`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`,
	);
	const image = await page.screenshot({ omitBackground: true });
	await page.close();
	return image;
}

/** An .ico file can hold PNG images: a header, one entry for each image, then the images. */
function ico(images: { size: number; data: Buffer }[]) {
	const header = Buffer.alloc(6 + images.length * 16);
	header.writeUInt16LE(1, 2);
	header.writeUInt16LE(images.length, 4);
	let offset = header.length;
	for (const [index, { size, data }] of images.entries()) {
		const entry = 6 + index * 16;
		header.writeUInt8(size, entry);
		header.writeUInt8(size, entry + 1);
		header.writeUInt16LE(1, entry + 4);
		header.writeUInt16LE(32, entry + 6);
		header.writeUInt32LE(data.length, entry + 8);
		header.writeUInt32LE(offset, entry + 12);
		offset += data.length;
	}
	return Buffer.concat([header, ...images.map(({ data }) => data)]);
}

const browser = await chromium.launch({ channel: "chromium" });
const tab = tileSvg({ share: 0.86, radius: ROUNDED });
const app = tileSvg({ share: 0.58, radius: ROUNDED });
writeFileSync("public/icons/icon.svg", faviconSvg());
writeFileSync(
	"public/favicon.ico",
	ico(
		await Promise.all(
			[16, 32, 48].map(async (size) => ({
				size,
				data: await png(browser, tab, size),
			})),
		),
	),
);
writeFileSync("public/icons/icon-192.png", await png(browser, app, 192));
writeFileSync("public/icons/icon-512.png", await png(browser, app, 512));
writeFileSync(
	"public/icons/icon-maskable-512.png",
	await png(browser, tileSvg({ share: 0.46, radius: SQUARE }), 512),
);
writeFileSync(
	"public/icons/apple-touch-icon.png",
	await png(browser, tileSvg({ share: 0.56, radius: SQUARE }), 180),
);
await browser.close();
