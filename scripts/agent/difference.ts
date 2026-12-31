import { readFileSync } from "node:fs";
import type { Browser } from "@playwright/test";

/** Smaller steps of a colour channel come from the smoothing of text and lines. */
const CHANNEL_TOLERANCE = 16;
/** Two runs of the same code can differ in a few pixels of a line. */
const NOISE_PIXELS = 40;

export type Difference = {
	/** Pixels that differ, from 0 to 1. A picture of another size counts as 1. */
	share: number;
	/** Where they are, in CSS pixels. */
	area?: { x: number; y: number; width: number; height: number };
};

const asUrl = (file: string) =>
	`data:image/png;base64,${readFileSync(file).toString("base64")}`;

/** Compares two pictures in the browser, which already has a PNG decoder. */
export async function differenceOf(
	browser: Browser,
	before: string,
	after: string,
	scale: number,
): Promise<Difference> {
	const page = await browser.newPage();
	try {
		// No named function in here: tsx adds a helper to it that the page does not have.
		const { share, box } = await page.evaluate(
			async ({ urls, tolerance, noise }) => {
				const [a, b] = await Promise.all(
					urls.map(async (url) => {
						const image = await createImageBitmap(
							await (await fetch(url)).blob(),
						);
						const canvas = new OffscreenCanvas(image.width, image.height);
						const context = canvas.getContext("2d");
						if (!context) throw new Error("No canvas.");
						context.drawImage(image, 0, 0);
						return context.getImageData(0, 0, image.width, image.height);
					}),
				);
				if (a.width !== b.width || a.height !== b.height)
					return { share: 1, box: null };
				let count = 0;
				let [left, top, right, bottom] = [a.width, a.height, -1, -1];
				for (let i = 0; i < a.data.length; i += 4) {
					const isSame = [0, 1, 2].every(
						(c) => Math.abs(a.data[i + c] - b.data[i + c]) <= tolerance,
					);
					if (isSame) continue;
					const x = (i / 4) % a.width;
					const y = Math.floor(i / 4 / a.width);
					count += 1;
					left = Math.min(left, x);
					right = Math.max(right, x);
					top = Math.min(top, y);
					bottom = Math.max(bottom, y);
				}
				if (count <= noise) return { share: 0, box: null };
				return {
					share: count / (a.width * a.height),
					box: [left, top, right - left + 1, bottom - top + 1],
				};
			},
			{
				urls: [asUrl(before), asUrl(after)],
				tolerance: CHANNEL_TOLERANCE,
				noise: NOISE_PIXELS,
			},
		);
		if (!box) return { share };
		const [x, y, width, height] = box.map((value) => Math.round(value / scale));
		return { share, area: { x, y, width, height } };
	} finally {
		await page.close();
	}
}
