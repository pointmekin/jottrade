import { describe, expect, it } from "vitest";
import { SITE_URL } from "@/lib/landing-head";
import {
	llmsText,
	robotsText,
	sitemapText,
	siteOrigin,
} from "@/lib/site-files";

const OWN = "https://journal.example.com";
const HOSTED = new URL(SITE_URL).origin;
const request = new Request("http://127.0.0.1:3000/robots.txt");

describe("the address of a server", () => {
	it("is the one from the settings, without its path", () => {
		expect(siteOrigin(request, `${OWN}/app`)).toBe(OWN);
	});

	it.each([undefined, "", "journal"])(
		"is the one of the request when the setting is %j",
		(address) => {
			expect(siteOrigin(request, address ?? "")).toBe("http://127.0.0.1:3000");
		},
	);
});

describe("the files for automatic tools", () => {
	it("never name the hosted app on another server", () => {
		for (const text of [
			robotsText(OWN),
			sitemapText(OWN),
			llmsText(OWN, true),
			llmsText(OWN, false),
		]) {
			expect(text).toContain(OWN);
			expect(text).not.toContain(HOSTED);
		}
	});

	it("keep automatic tools out of /api/ only", () => {
		expect(robotsText(OWN).match(/^Disallow:.*/gm)).toEqual([
			"Disallow: /api/",
		]);
	});

	it("list only the pages without a sign-in", () => {
		expect(sitemapText(OWN).match(/<loc>.*?<\/loc>/g)).toEqual([
			`<loc>${OWN}/</loc>`,
			`<loc>${OWN}/ai-tools</loc>`,
		]);
	});

	it("say if the server has a connection for AI tools", () => {
		expect(llmsText(OWN, true)).toContain(`is ${OWN}/mcp.`);
		const off = llmsText(OWN, false);
		expect(off).toContain("This server has no connection for AI tools.");
		expect(off).not.toContain("/mcp");
	});
});
