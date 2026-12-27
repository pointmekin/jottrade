const MIN_SECRET_LENGTH = 32;
// Better Auth uses this text when no secret is set, so everybody knows it.
const LIBRARY_SECRET = "better-auth-secret-12345678901234567890";
const HOW_TO_MAKE_A_SECRET = "Make one with: openssl rand -hex 32";

type Settings = Record<string, string | undefined>;

function secretProblem(secret: string | undefined) {
	if (!secret) return `BETTER_AUTH_SECRET is not set. ${HOW_TO_MAKE_A_SECRET}`;
	if (secret.length < MIN_SECRET_LENGTH || secret === LIBRARY_SECRET)
		return `BETTER_AUTH_SECRET is an example, or it is shorter than ${MIN_SECRET_LENGTH} characters. ${HOW_TO_MAKE_A_SECRET}`;
}

function addressProblem(address: string | undefined) {
	if (!/^https?:$/.test(URL.parse(address ?? "")?.protocol ?? ""))
		return "BETTER_AUTH_URL must be the address that you open in the browser, for example http://localhost:3000";
}

/** What the owner of the server must correct before the first start. It never shows a value. */
export function settingsProblems(env: Settings): string[] {
	return [
		env.DATABASE_URL ? undefined : "DATABASE_URL is not set.",
		secretProblem(env.BETTER_AUTH_SECRET),
		addressProblem(env.BETTER_AUTH_URL),
	].filter((problem) => problem !== undefined);
}
