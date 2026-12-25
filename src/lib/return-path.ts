import { z } from "zod";

/** Where a sign-in goes without another address. */
export const SIGNED_IN_HOME = "/home";

/** Any origin does: only a path inside the app keeps it. */
const APP = "https://app.invalid";

/** They would send a signed-in visitor away again, or they are not a page. */
const NOT_A_RETURN =
	/^\/(?:$|(?:sign-in|sign-up|forgot-password|reset-password|two-factor|api)(?:\/|$))/;

/**
 * The page that a signed-out visitor asked for, when it is an address inside this app.
 * The browser reads "//host", "/\host" and "/<tab>/host" as another site, so the address is
 * read in the same way first, and the result is checked again.
 */
export function returnPath(value: unknown): string | undefined {
	if (typeof value !== "string" || !value.startsWith("/")) return undefined;
	if (!URL.canParse(value, APP)) return undefined;
	const { origin, pathname, search, hash } = new URL(value, APP);
	if (origin !== APP || pathname.startsWith("//")) return undefined;
	if (NOT_A_RETURN.test(pathname)) return undefined;
	const path = pathname + search + hash;
	return path === SIGNED_IN_HOME ? undefined : path;
}

/** The search of the sign-in pages. A bad address leaves the search. */
export const returnSearchSchema = z.object({
	next: z.unknown().transform(returnPath).optional(),
});
