import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { landingHead, SHARE_IMAGE, SITE_URL } from "@/lib/landing-head";
import { lowerScriptPriority } from "@/lib/landing-html";

it("names one address in the head, the robots file and the sitemap", () => {
	expect(landingHead().links).toEqual([{ rel: "canonical", href: SITE_URL }]);
	expect(readFileSync("public/robots.txt", "utf8")).toContain(
		`Sitemap: ${SITE_URL}sitemap.xml`,
	);
	expect(readFileSync("public/sitemap.xml", "utf8")).toContain(
		`<loc>${SITE_URL}</loc>`,
	);
});

it("has a share image with the stated size (run `npm run share-image` after a change)", () => {
	const png = readFileSync(`public/${SHARE_IMAGE.path}`);
	expect(png.readUInt32BE(16)).toBe(SHARE_IMAGE.width);
	expect(png.readUInt32BE(20)).toBe(SHARE_IMAGE.height);
});

it("lets the scripts of the landing page wait, and nothing else", () => {
	const font = '<link rel="preload" href="/a.woff2" as="font"/>';
	expect(
		lowerScriptPriority(`<link rel="modulepreload" href="/a.js"/>${font}`),
	).toBe(`<link rel="modulepreload" fetchpriority="low" href="/a.js"/>${font}`);
});
