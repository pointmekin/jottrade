import { LICENCE_URL, REPOSITORY_URL } from "@/components/landing/links";

/**
 * The public site. The build writes the landing page once, for each server, so a server that
 * someone hosts also names this address. A search engine then sees one page and not many copies.
 */
export const SITE_URL = "https://jottrade.vercel.app/";

const TITLE = "JotTrade: a trading journal for the numbers and the reasons";
const DESCRIPTION =
	"A free, open source trading journal. It puts each result next to what you thought, checks your own rules before a trade, and shows what your habits add up to.";

/** `npm run share-image` draws it. */
export const SHARE_IMAGE = {
	path: "share.png",
	width: 1200,
	height: 630,
	alt: "JotTrade. Your broker keeps score. Write down why.",
} as const;

const SHARE_IMAGE_URL = `${SITE_URL}${SHARE_IMAGE.path}`;

/** What the page is, for a search engine. Each fact is also on the page. */
const STRUCTURED_DATA = {
	"@context": "https://schema.org",
	"@type": "WebApplication",
	name: "JotTrade",
	url: SITE_URL,
	description: DESCRIPTION,
	image: SHARE_IMAGE_URL,
	applicationCategory: "FinanceApplication",
	operatingSystem: "Any",
	isAccessibleForFree: true,
	license: LICENCE_URL,
	sameAs: REPOSITORY_URL,
	offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
};

export const landingHead = () => ({
	meta: [
		{ title: TITLE },
		{ name: "description", content: DESCRIPTION },
		{ property: "og:site_name", content: "JotTrade" },
		{ property: "og:type", content: "website" },
		{ property: "og:url", content: SITE_URL },
		{ property: "og:title", content: TITLE },
		{ property: "og:description", content: DESCRIPTION },
		{ property: "og:image", content: SHARE_IMAGE_URL },
		{ property: "og:image:width", content: String(SHARE_IMAGE.width) },
		{ property: "og:image:height", content: String(SHARE_IMAGE.height) },
		{ property: "og:image:alt", content: SHARE_IMAGE.alt },
		{ name: "twitter:card", content: "summary_large_image" },
		{ "script:ld+json": STRUCTURED_DATA },
	],
	links: [{ rel: "canonical", href: SITE_URL }],
});
