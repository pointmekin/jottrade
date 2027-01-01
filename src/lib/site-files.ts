import {
	LICENCE_URL,
	REPOSITORY_URL,
	SELF_HOSTING_URL,
	SKILLS_URL,
} from "@/components/landing/links";

/** The page for AI tools. */
const AI_TOOLS_PATH = "/ai-tools";

/** Each page that a visitor can read without an account. */
const PUBLIC_PAGES = ["/", AI_TOOLS_PATH];

/**
 * The address of this server. Someone can host their own, so a file must not name the address of
 * the hosted app as its own.
 */
export function siteOrigin(
	request: Request,
	address = process.env.BETTER_AUTH_URL,
) {
	const own = address && URL.canParse(address) ? address : request.url;
	// react-doctor-disable-next-line react-doctor/no-unguarded-throwing-parse-call -- both addresses are good here.
	return new URL(own).origin;
}

export const robotsText = (origin: string) =>
	`# https://www.robotstxt.org/robotstxt.html
User-agent: *
Disallow: /api/

Sitemap: ${origin}/sitemap.xml
`;

export const sitemapText = (origin: string) =>
	`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${PUBLIC_PAGES.map((path) => `	<url><loc>${origin}${path}</loc></url>`).join("\n")}
</urlset>
`;

/** The form of https://llmstxt.org. */
export const llmsText = (origin: string, hasAiConnections: boolean) =>
	`# JotTrade

> JotTrade is a free, open source trading journal. A trader imports or logs trades, checks them against their own rules, writes down why they took them, and sees how much each kind of mistake costs.

What JotTrade does not do:

- It gives no signals and no advice on what to buy or sell.
- It cannot place, change or stop an order at a broker.
- It shows a journal only to its owner, and to an AI tool that the owner connected.

${
	hasAiConnections
		? `An AI tool can read the journal of a trader on this server, after the trader signs in and agrees. The address for the Model Context Protocol (MCP) is ${origin}/mcp. The tools only read.`
		: "This server has no connection for AI tools. Its owner did not turn it on."
}

## Docs

- [AI tools](${origin}${AI_TOOLS_PATH}): how to connect an AI tool, what it can read, what leaves the journal, and how to end a connection
- [Skills](${SKILLS_URL}): a weekly review, a check before a trade and a full audit, for an AI tool that is connected
- [Host it yourself](${SELF_HOSTING_URL}): run JotTrade on your own server with Docker

## Source

- [Source code](${REPOSITORY_URL}): the whole app
- [Licence](${LICENCE_URL}): AGPL-3.0
`;
