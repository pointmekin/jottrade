import { randomUUID } from "node:crypto";
import { and, eq, isNotNull } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Tokens } from "./ai-tool-fixture";

// Runs in `npm run verify` on the seeded database, through the real Better Auth and MCP packages.
const verifyUrl = process.env.VERIFY_DATABASE_URL;

const browser = vi.hoisted(() => ({ cookie: "" }));
vi.mock("@tanstack/react-start/server", () => ({
	getRequestHeaders: () => new Headers({ cookie: browser.cookie }),
}));
vi.mock("@better-auth/cimd/node", () => ({
	fetchClientMetadataResource: async () => {
		const { toolDocument } = await import("./ai-tool-fixture");
		return Response.json(toolDocument);
	},
}));

const PASSWORD = "jottrade-dev-password";
const ALICE_ACCOUNTS = [1, 2, 3];
const BOB_ACCOUNT = 4;

describe.skipIf(!verifyUrl)("the connection of an AI tool", () => {
	let tool: typeof import("./ai-tool-fixture");
	let store: typeof import("@/ai/connections");
	let consent: typeof import("@/ai/consent");
	let auth: typeof import("@/lib/auth").auth;
	let db: typeof import("@/db").db;
	let schema: typeof import("@/db/schema");
	let alice: { userId: string; cookie: string };
	let bob: { userId: string; cookie: string };

	const cookieOf = (headers: Headers) =>
		headers
			.getSetCookie()
			.map((value) => value.split(";")[0])
			.join("; ");
	async function signIn(email: string) {
		const { headers, response } = await auth.api.signInEmail({
			body: { email, password: PASSWORD },
			returnHeaders: true,
		});
		return { userId: response.user.id, cookie: cookieOf(headers) };
	}
	/** A user of this test only, so the seed users stay as they are. */
	async function signUp() {
		const email = `ai-${randomUUID()}@jottrade.test`;
		const { headers, response } = await auth.api.signUpEmail({
			body: { name: "AI Fixture", email, password: PASSWORD },
			returnHeaders: true,
		});
		const userId = response.user.id;
		const [account] = await db
			.select({ id: schema.portfolios.id })
			.from(schema.portfolios)
			.where(eq(schema.portfolios.userId, userId));
		return {
			email,
			userId,
			cookie: cookieOf(headers),
			accountId: account.id,
		};
	}
	const connect = (
		user: { userId: string; cookie: string },
		accountIds: number[],
		readsNotes = false,
	) => {
		browser.cookie = user.cookie;
		return tool.connectTool(user, accountIds, readsNotes);
	};
	const connectionsOf = (userId: string) => store.listConnections(userId);
	const statusOf = async ({ access_token }: Tokens) =>
		(await tool.callMcp(access_token, "tools/list")).status;

	beforeAll(async () => {
		expect(process.env.DATABASE_URL).toBe(verifyUrl);
		tool = await import("./ai-tool-fixture");
		store = await import("@/ai/connections");
		consent = await import("@/ai/consent");
		({ auth } = await import("@/lib/auth"));
		({ db } = await import("@/db"));
		schema = await import("@/db/schema");
		alice = await signIn("alice@jottrade.test");
		bob = await signIn("bob@jottrade.test");
	});

	it("shows the tool, its site and the accounts of the trader only", async () => {
		browser.cookie = alice.cookie;
		const { page, request } = await tool.askToConnect(alice.cookie);
		expect(page.pathname).toBe("/api/connect");
		const shown = await consent.readConnectRequest(alice.userId, request);
		expect(shown).toMatchObject({
			name: "Invented Tool",
			site: "tool.example",
			returnsTo: "http://127.0.0.1:4999/callback",
		});
		// Other files also add accounts to this user, in any order of the files.
		const owned = await db
			.select({ id: schema.portfolios.id })
			.from(schema.portfolios)
			.where(eq(schema.portfolios.userId, alice.userId));
		const shownIds = shown?.accounts.map(({ id }) => id);
		expect(shownIds).toHaveLength(owned.length);
		expect(new Set(shownIds)).toEqual(new Set(owned.map(({ id }) => id)));
		expect(shownIds).toEqual(expect.arrayContaining(ALICE_ACCOUNTS));
		expect(shownIds).not.toContain(BOB_ACCOUNT);
	});

	it("refuses a changed request and an account of another user", async () => {
		browser.cookie = alice.cookie;
		const { page, request } = await tool.askToConnect(alice.cookie);
		const { encodeRequest } = await import("@/lib/ai-connection");
		page.searchParams.set("redirect_uri", "https://thief.example/callback");
		const changed = encodeRequest(page.search.slice(1));
		expect(await consent.readConnectRequest(alice.userId, changed)).toBeNull();
		const before = await connectionsOf(alice.userId);
		for (const choice of [
			{ request: changed, accountIds: [1] },
			{ request, accountIds: [1, BOB_ACCOUNT] },
		])
			await expect(
				consent.allowConnection(alice.userId, {
					...choice,
					timeZone: "UTC",
					readsNotes: false,
				}),
			).rejects.toThrow();
		expect(await connectionsOf(alice.userId)).toEqual(before);
	});

	it("gives nothing when the trader refuses", async () => {
		browser.cookie = alice.cookie;
		const { request } = await tool.askToConnect(alice.cookie);
		const url = new URL(await consent.refuseConnection(request));
		expect(url.searchParams.get("error")).toBe("access_denied");
		expect(url.searchParams.has("code")).toBe(false);
	});

	/** A trade in the account, in the order of the ids. */
	const tradeOf = async (accountId: number) => {
		const [trade] = await db
			.select({ id: schema.trades.id })
			.from(schema.trades)
			.where(eq(schema.trades.portfolioId, accountId))
			.orderBy(schema.trades.id)
			.limit(1);
		return trade.id;
	};

	it("reads the chosen account and no other, with each tool", async () => {
		const tokens = await connect(alice, [2]);
		const { accounts } = await tool.askTool(tokens, "list_accounts");
		expect(accounts.map(({ id }: { id: number }) => id)).toEqual([2]);
		const { result } = await tool.readMcp(
			await tool.callMcp(tokens.access_token, "tools/list"),
		);
		const tools = tool.accountTools(await tradeOf(2));
		// A new tool must join this test.
		expect(
			result.tools.map(({ name }: { name: string }) => name).sort(),
		).toEqual(["list_accounts", ...tools.map(([name]) => name)].sort());
		for (const [name, question] of tools)
			expect((await tool.askTool(tokens, name, question)).account.id).toBe(2);

		for (const [name, question] of tools) {
			const refusals = await Promise.all(
				[1, BOB_ACCOUNT, 999_999].map((account) =>
					tool.callTool(tokens, name, { ...question, account }),
				),
			);
			// The same words for each, so the tool cannot learn which accounts exist.
			expect(new Set(refusals.map(({ text }) => text)).size, name).toBe(1);
			expect(refusals[0].text).toContain("cannot read this account");
			expect(refusals.every(({ isError }) => isError)).toBe(true);
		}
	});

	it("gives no trade of another account or user by its id", async () => {
		const tokens = await connect(alice, [2]);
		const refusals = await Promise.all(
			[await tradeOf(1), await tradeOf(BOB_ACCOUNT), 999_999].map((trade) =>
				tool.callTool(tokens, "get_trade", { trade }),
			),
		);
		expect(refusals.every(({ isError }) => isError)).toBe(true);
		expect(new Set(refusals.map(({ text }) => text)).size).toBe(1);
	});

	it("gives notes only when the trader turned them on", async () => {
		const [trade] = await db
			.select({ id: schema.trades.id, notes: schema.trades.notes })
			.from(schema.trades)
			.where(
				and(eq(schema.trades.portfolioId, 2), isNotNull(schema.trades.notes)),
			)
			.limit(1);
		const question = { trade: trade.id };
		const off = await connect(alice, [2]);
		const { text } = await tool.callTool(off, "get_trade", question);
		expect(text).not.toContain(trade.notes);
		const on = await connect(alice, [2], true);
		const answer = await tool.askTool(on, "get_trade", question);
		expect(answer.notes.note).toBe(trade.notes);
		const [withNotes, without] = await connectionsOf(alice.userId);
		expect([withNotes.readsNotes, without.readsNotes]).toEqual([true, false]);
	});

	it("keeps two users apart", async () => {
		const [hers, his] = [
			await connect(alice, [1]),
			await connect(bob, [BOB_ACCOUNT]),
		];
		const names = async (tokens: Tokens) =>
			(await tool.askTool(tokens, "list_accounts")).accounts.map(
				({ id }: { id: number }) => id,
			);
		expect(await names(hers)).toEqual([1]);
		expect(await names(his)).toEqual([BOB_ACCOUNT]);
		const [connection] = await connectionsOf(alice.userId);
		expect(await store.endConnection(bob.userId, connection.id)).toBe(false);
		expect(await store.countRequest(bob.userId, connection.id)).toBeUndefined();
		expect(await statusOf(hers)).toBe(200);
	});

	it("stops at once when the trader ends it, also with a good token", async () => {
		const user = await signUp();
		const tokens = await connect(user, [user.accountId]);
		expect(await statusOf(tokens)).toBe(200);
		const [connection] = await connectionsOf(user.userId);
		expect(connection).toMatchObject({
			name: "Invented Tool",
			site: "tool.example",
		});
		expect(connection.lastUsedAt).toBeInstanceOf(Date);

		expect(await store.endConnection(user.userId, connection.id)).toBe(true);
		const refused = await tool.callMcp(tokens.access_token, "tools/list");
		expect(refused.status).toBe(401);
		expect(refused.headers.get("www-authenticate")).toContain("invalid_token");
		const renewed = await tool.refresh(tokens);
		expect(renewed.status).toBe(400);
		expect(await renewed.json()).toMatchObject({ error: "invalid_grant" });
		for (const table of [schema.oauthConsent, schema.oauthRefreshToken])
			expect(
				await db.select().from(table).where(eq(table.userId, user.userId)),
			).toEqual([]);
	});

	it("gives no token for a code when the trader ended the connection first", async () => {
		const user = await signUp();
		browser.cookie = user.cookie;
		const { request, verifier } = await tool.askToConnect(user.cookie);
		const url = await consent.allowConnection(user.userId, {
			request,
			accountIds: [user.accountId],
			timeZone: "UTC",
			readsNotes: false,
		});
		await store.endEveryConnection(user.userId);
		const response = await tool.postToken({
			grant_type: "authorization_code",
			code: new URL(url).searchParams.get("code") ?? "",
			code_verifier: verifier,
			redirect_uri: "http://127.0.0.1:4999/callback",
		});
		expect(response.status).toBe(400);
	});

	it("stays when the trader signs out of the browser, and gets a new token", async () => {
		const user = await signUp();
		const tokens = await connect(user, [user.accountId]);
		await auth.api.signOut({ headers: new Headers({ cookie: user.cookie }) });
		expect(await statusOf(tokens)).toBe(200);
		const renewed = await tool.refresh(tokens);
		expect(renewed.status).toBe(200);
		expect(await statusOf(await renewed.json())).toBe(200);
	});

	it("ends with a password reset", async () => {
		const user = await signUp();
		const tokens = await connect(user, [user.accountId]);
		await auth.api.requestPasswordReset({ body: { email: user.email } });
		const [{ identifier }] = await db
			.select({ identifier: schema.verification.identifier })
			.from(schema.verification)
			.where(eq(schema.verification.value, user.userId));
		await auth.api.resetPassword({
			body: {
				newPassword: "jottrade-new-password",
				token: identifier.replace("reset-password:", ""),
			},
		});
		expect(await statusOf(tokens)).toBe(401);
		expect(await connectionsOf(user.userId)).toEqual([]);
	});

	it("goes with the user", async () => {
		const user = await signUp();
		const tokens = await connect(user, [user.accountId]);
		await auth.api.deleteUser({
			body: { password: PASSWORD },
			headers: new Headers({ cookie: user.cookie }),
		});
		expect(await statusOf(tokens)).toBe(401);
		for (const table of [
			schema.aiConnections,
			schema.oauthConsent,
			schema.oauthRefreshToken,
		])
			expect(
				await db.select().from(table).where(eq(table.userId, user.userId)),
			).toEqual([]);
	});

	it("counts parallel requests in one limit, and opens again after a minute", async () => {
		const user = await signUp();
		const tokens = await connect(user, [user.accountId]);
		const [{ id }] = await connectionsOf(user.userId);
		const setCount = (requestCount: number, windowStartedAt = new Date()) =>
			db
				.update(schema.aiConnections)
				.set({ requestCount, windowStartedAt })
				.where(eq(schema.aiConnections.id, id));
		await setCount(store.REQUESTS_PER_MINUTE - 2);
		const statuses = await Promise.all(
			Array.from({ length: 6 }, () => statusOf(tokens)),
		);
		expect(statuses.sort()).toEqual([200, 200, 429, 429, 429, 429]);
		const refused = await tool.callMcp(tokens.access_token, "tools/list");
		const wait = Number(refused.headers.get("retry-after"));
		expect(wait).toBeGreaterThan(0);
		expect(wait).toBeLessThanOrEqual(60);
		expect((await refused.json()).error.message).toContain("Too many requests");
		await setCount(500, new Date(Date.now() - 61_000));
		expect(await statusOf(tokens)).toBe(200);
	});

	it("stores no token as text", async () => {
		const user = await signUp();
		const tokens = await connect(user, [user.accountId]);
		const [stored] = await db
			.select({ token: schema.oauthRefreshToken.token })
			.from(schema.oauthRefreshToken)
			.where(eq(schema.oauthRefreshToken.userId, user.userId));
		expect(tokens.refresh_token).not.toContain(stored.token);
		expect(
			await db
				.select()
				.from(schema.oauthAccessToken)
				.where(eq(schema.oauthAccessToken.userId, user.userId)),
		).toEqual([]);
	});

	it("opens no other endpoint of the plugins over HTTP", async () => {
		const { CLOSED_AUTH_PATHS } = await import("@/ai/auth-plugins");
		const open = [
			"/jwks",
			"/oauth2/authorize",
			"/oauth2/token",
			"/oauth2/revoke",
		];
		const paths = Object.values(auth.api).flatMap((endpoint) => {
			const { path, options } = endpoint as {
				path?: string;
				options?: { metadata?: { SERVER_ONLY?: boolean } };
			};
			const isPlugin = path === "/jwks" || path === "/token";
			return path &&
				!options?.metadata?.SERVER_ONLY &&
				(isPlugin || path.startsWith("/oauth2/"))
				? [path]
				: [];
		});
		expect(paths.length).toBeGreaterThan(open.length);
		expect(paths.filter((path) => !CLOSED_AUTH_PATHS.includes(path))).toEqual(
			expect.arrayContaining(open),
		);
		expect(
			paths.filter(
				(path) => !CLOSED_AUTH_PATHS.includes(path) && !open.includes(path),
			),
		).toEqual([]);
	});
});
