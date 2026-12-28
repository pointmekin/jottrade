import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { base32 } from "@better-auth/utils/base32";
import { createOTP } from "@better-auth/utils/otp";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
	createDatabase,
	dropDatabase,
	migrateDatabase,
} from "../../scripts/db/database";
import { requireTarget } from "../../scripts/db/target";

// `npm run verify` runs this file, through the real Better Auth instance and its
// HTTP handler. "first" needs a server with no user, so it gets its own database.
const verifyUrl = process.env.VERIFY_DATABASE_URL;
const PASSWORD = "jottrade-dev-password";
const NEW_PASSWORD = "jottrade-new-password";
const ORIGIN = "http://127.0.0.1:3101";
const CLIENT_ID = "sentinel-google-id";
const CLOSED = { status: 403, code: "SIGN_UP_CLOSED" };

const connect = vi.spyOn(Pool.prototype, "connect");
const newEmail = () => `mode-${randomUUID()}@jottrade.test`;

/** A process with this value: every module reads the environment again. */
async function startServer(mode: string, databaseUrl: string) {
	vi.resetModules();
	vi.stubEnv("SIGN_UP_MODE", mode);
	vi.stubEnv("DATABASE_URL", databaseUrl);
	vi.stubEnv("BETTER_AUTH_URL", ORIGIN);
	vi.stubEnv("GOOGLE_CLIENT_ID", CLIENT_ID);
	vi.stubEnv("GOOGLE_CLIENT_SECRET", "sentinel-google-secret");
	const { auth } = await import("@/lib/auth");
	const { db } = await import("@/db");
	const schema = await import("@/db/schema");
	const signUp = await import("@/db/sign-up");
	return { auth, db, schema, ...signUp };
}
type Server = Awaited<ReturnType<typeof startServer>>;

async function call(server: Server, path: string, body?: object, cookie = "") {
	const response = await server.auth.handler(
		new Request(`${ORIGIN}/api/auth${path}`, {
			method: body ? "POST" : "GET",
			headers: { origin: ORIGIN, "content-type": "application/json", cookie },
			body: body && JSON.stringify(body),
		}),
	);
	const text = await response.text();
	const data = text ? JSON.parse(text) : null;
	return {
		status: response.status,
		code: data?.code,
		data,
		location: response.headers.get("location"),
		cookie: response.headers
			.getSetCookie()
			.map((value) => value.split(";")[0])
			.join("; "),
	};
}

const signUpEmail = (server: Server, email = newEmail()) =>
	call(server, "/sign-up/email", { name: "Mode", email, password: PASSWORD });
const signInEmail = (server: Server, email: string, password = PASSWORD) =>
	call(server, "/sign-in/email", { email, password });

const { privateKey, publicKey } = generateKeyPairSync("rsa", {
	modulusLength: 2048,
});

function googleToken(email: string) {
	const now = Math.floor(Date.now() / 1000);
	const encode = (part: object) =>
		Buffer.from(JSON.stringify(part)).toString("base64url");
	const content = `${encode({ alg: "RS256", kid: "fake" })}.${encode({
		iss: "https://accounts.google.com",
		aud: CLIENT_ID,
		sub: `google-${email}`,
		email,
		email_verified: true,
		name: "Mode",
		iat: now,
		exp: now + 600,
	})}`;
	const signature = sign("sha256", Buffer.from(content), privateKey);
	return `${content}.${signature.toString("base64url")}`;
}

/** Google's two answers that the server asks for. The code is the email. */
async function fakeGoogle(input: string | URL | Request, init?: RequestInit) {
	const url = String(input instanceof Request ? input.url : input);
	if (url.startsWith("https://oauth2.googleapis.com/token")) {
		const email = new URLSearchParams(String(init?.body)).get("code") ?? "";
		return Response.json({
			access_token: "fake",
			token_type: "Bearer",
			expires_in: 600,
			id_token: googleToken(email),
		});
	}
	if (url === "https://www.googleapis.com/oauth2/v3/certs") {
		const key = { ...publicKey.export({ format: "jwk" }), kid: "fake" };
		return Response.json({ keys: [{ ...key, alg: "RS256", use: "sig" }] });
	}
	throw new Error(`Unexpected request to ${url}`);
}

/** The whole redirect flow. Google itself is the only fake part. */
async function continueWithGoogle(server: Server, email: string) {
	const start = await call(server, "/sign-in/social", {
		provider: "google",
		callbackURL: "/home",
	});
	const state = new URL(start.data.url).searchParams.get("state");
	const query = new URLSearchParams({ code: email, state: state ?? "" });
	return call(server, `/callback/google?${query}`, undefined, start.cookie);
}

const googleTokenCall = (server: Server, email: string) =>
	call(server, "/sign-in/social", {
		provider: "google",
		idToken: { token: googleToken(email) },
	});

async function emails(server: Server) {
	const rows = await server.db
		.select({ email: server.schema.user.email })
		.from(server.schema.user);
	return rows.map((row) => row.email);
}

async function expectNoNewAccount(server: Server, existing: string) {
	const before = (await emails(server)).sort();
	const stranger = newEmail();
	expect(await signUpEmail(server, stranger)).toMatchObject(CLOSED);
	// The same answer, so it does not say who has an account.
	expect(await signUpEmail(server, existing)).toMatchObject(CLOSED);
	await expect(
		server.auth.api.signUpEmail({
			body: { name: "Mode", email: stranger, password: PASSWORD },
		}),
	).rejects.toMatchObject({ body: { code: CLOSED.code } });
	expect(await continueWithGoogle(server, stranger)).toMatchObject({
		status: 302,
		location: "/sign-up",
	});
	expect(await googleTokenCall(server, stranger)).toMatchObject(CLOSED);
	expect((await emails(server)).sort()).toEqual(before);
}

async function resetToken(server: Server, email: string) {
	const log = vi.spyOn(console, "log").mockImplementation(() => {});
	const info = vi.spyOn(console, "info").mockImplementation(() => {});
	await call(server, "/request-password-reset", {
		email,
		redirectTo: "/reset-password",
	});
	log.mockRestore();
	info.mockRestore();
	const rows = await server.db.select().from(server.schema.verification);
	const newest = rows
		.filter((row) => row.identifier.startsWith("reset-password:"))
		.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
	return newest.identifier.replace("reset-password:", "");
}

const resetPassword = (server: Server, token: string) =>
	call(server, "/reset-password", { token, newPassword: NEW_PASSWORD });

/** Password reset, then sign-in with the new password and a two-factor code. */
async function expectAccountWorks(server: Server, email: string) {
	expect((await signInEmail(server, email)).status).toBe(200);
	const token = await resetToken(server, email);
	expect((await resetPassword(server, token)).status).toBe(200);
	const { cookie } = await signInEmail(server, email, NEW_PASSWORD);

	const enabled = await call(
		server,
		"/two-factor/enable",
		{ password: NEW_PASSWORD },
		cookie,
	);
	const secret = new URL(enabled.data.totpURI).searchParams.get("secret") ?? "";
	const code = () =>
		createOTP(new TextDecoder().decode(base32.decode(secret))).totp();
	await call(server, "/two-factor/verify-totp", { code: await code() }, cookie);
	const challenge = await signInEmail(server, email, NEW_PASSWORD);
	expect(challenge.data).toMatchObject({ twoFactorRedirect: true });
	const verified = await call(
		server,
		"/two-factor/verify-totp",
		{ code: await code() },
		challenge.cookie,
	);
	expect(verified.status).toBe(200);
}

describe.skipIf(!verifyUrl)("sign-up mode on the verify server", () => {
	const url = verifyUrl ?? "";
	const emptyUrl = `${url}_first`;

	beforeAll(async () => {
		vi.stubGlobal("fetch", fakeGoogle);
		const target = requireTarget({ DATABASE_URL: emptyUrl });
		await createDatabase(target);
		await migrateDatabase(target);
	});

	afterAll(async () => {
		vi.unstubAllGlobals();
		vi.unstubAllEnvs();
		const pools = new Set(connect.mock.contexts as Pool[]);
		await Promise.all([...pools].map((pool) => pool.end()));
		await dropDatabase(requireTarget({ DATABASE_URL: emptyUrl }));
	});

	it.each(["", "open"])("lets anyone in with %j", async (mode) => {
		const server = await startServer(mode, url);
		const [email, viaGoogle] = [newEmail(), newEmail()];

		expect((await signUpEmail(server, email)).status).toBe(200);
		expect((await continueWithGoogle(server, viaGoogle)).location).toBe(
			"/home",
		);
		expect(await emails(server)).toEqual(
			expect.arrayContaining([email, viaGoogle]),
		);
		await expectAccountWorks(server, email);
	});

	it("makes no account when closed, and keeps the accounts that exist", async () => {
		const open = await startServer("open", url);
		const [email, viaGoogle] = [newEmail(), newEmail()];
		await signUpEmail(open, email);
		await continueWithGoogle(open, viaGoogle);

		const server = await startServer("closed", url);
		await expectNoNewAccount(server, email);
		expect((await continueWithGoogle(server, viaGoogle)).location).toBe(
			"/home",
		);
		expect((await googleTokenCall(server, viaGoogle)).status).toBe(200);
		await expectAccountWorks(server, email);
	});

	it("is closed with first when the server has people already", async () => {
		const server = await startServer("first", url);
		await expectNoNewAccount(server, "alice@jottrade.test");
	});

	it("makes one account from many sign-ups at the same moment", async () => {
		const server = await startServer("first", emptyUrl);
		for (let round = 0; round < 5; round++) {
			await server.db.delete(server.schema.user);
			const results = await Promise.all([
				...Array.from({ length: 6 }, () => signUpEmail(server)),
				...Array.from({ length: 3 }, () =>
					continueWithGoogle(server, newEmail()),
				),
			]);
			const winners = results.filter(
				({ status, location }) => status === 200 || location === "/home",
			);
			expect(winners).toHaveLength(1);
			expect(await emails(server)).toHaveLength(1);
		}
	});

	it("refuses the second person when both found an empty server", async () => {
		const server = await startServer("first", emptyUrl);
		await server.db.delete(server.schema.user);
		expect([await server.isSignUpOpen(), await server.isSignUpOpen()]).toEqual([
			true,
			true,
		]);

		const add = async () =>
			server.db.insert(server.schema.user).values({
				id: randomUUID(),
				name: "Mode",
				email: newEmail(),
				...(await server.newUserFields()),
			});
		await add();
		await expect(add()).rejects.toThrow();
		expect(await emails(server)).toHaveLength(1);
	});

	it("closes after the first person, and opens again when that account is deleted", async () => {
		const server = await startServer("first", emptyUrl);
		await server.db.delete(server.schema.user);
		const [first, second] = [newEmail(), newEmail()];
		const { cookie } = await signUpEmail(server, first);
		await expectNoNewAccount(server, first);
		const oldToken = await resetToken(server, first);

		const deleted = await call(
			server,
			"/delete-user",
			{ password: PASSWORD },
			cookie,
		);
		expect(deleted.status).toBe(200);
		expect((await signUpEmail(server, second)).status).toBe(200);
		expect(await emails(server)).toEqual([second]);

		// The second person has the same id. Nothing of the first one may work.
		expect((await resetPassword(server, oldToken)).code).toBe("INVALID_TOKEN");
		const session = await call(server, "/get-session", undefined, cookie);
		expect(session.data).toBeNull();
		await expectAccountWorks(server, second);
	});
});
