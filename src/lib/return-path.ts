import { z } from "zod";

/** Where a sign-in goes without another address. */
export const SIGNED_IN_HOME = "/home";

/** Any origin does: only a path inside the app keeps it. */
const APP = "https://app.invalid";

/** They would send a signed-in visitor away again, or they are not a page. */
const NOT_A_RETURN =
	/^\/(?:$|(?:sign-in|sign-up|forgot-password|reset-password|two-factor|api)(?:\/|$))/i;

/** The address as the browser reads it. Undefined for a place outside the app, or no page to return to. */
function insideApp(value: string) {
	if (!URL.canParse(value, APP)) return undefined;
	const url = new URL(value, APP);
	const isOutside = url.origin !== APP || url.pathname.startsWith("//");
	return isOutside || NOT_A_RETURN.test(url.pathname) ? undefined : url;
}

/** The router opens an encoded address as the plain one. A broken encoding is no page. */
function decoded(pathname: string) {
	try {
		return decodeURIComponent(pathname);
	} catch {
		return "/";
	}
}

/**
 * The page that a signed-out visitor asked for, when it is an address inside this app.
 * The browser reads "//host", "/\host" and "/<tab>/host" as another site, so the address is
 * read in the same way first, and its decoded form is checked again.
 */
export function returnPath(value: unknown): string | undefined {
	if (typeof value !== "string" || !value.startsWith("/")) return undefined;
	const url = insideApp(value);
	if (!url || !insideApp(decoded(url.pathname))) return undefined;
	const path = url.pathname + url.search + url.hash;
	return path === SIGNED_IN_HOME ? undefined : path;
}

/** The search of the sign-in pages. A bad address leaves the search. */
export const returnSearchSchema = z.object({
	next: z.unknown().transform(returnPath).optional(),
});

/**
 * After a sign-out in this tab, the next person starts on Home, not on the page of the last one.
 * Only a sign-in ends it: the session of the last person stays readable for a moment.
 */
let hasSignedOut = false;

export const noteSignOut = (isSignedOut: boolean) => {
	hasSignedOut = isSignedOut;
};

/** The return address of a page that needs a sign-in. */
export const returnPathOf = (href: string) =>
	hasSignedOut ? undefined : returnPath(href);
