import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { APIRequestContext, Page } from "@playwright/test";
import { Pool } from "pg";
import { expect, open, SEED_PASSWORD, SeedUser, signIn, test } from "./support";

const RETURNS_TO = "http://127.0.0.1:4999/callback";
// The database tests leave connections of another tool.
const TOOL_NAME = "Browser Tool";
const BASE_URL = process.env.VERIFY_BASE_URL ?? "";
const RESOURCE = `${BASE_URL}/mcp`;

// A real AI tool publishes itself on its site. The suite has no internet, so it adds the tool to the disposable database.
const pool = new Pool({ connectionString: process.env.VERIFY_DATABASE_URL });
test.afterAll(() => pool.end());
test.describe.configure({ mode: "default" });

async function addTool(page: Page) {
	const id = `tool-${randomUUID()}`;
	// The first request to the sign-in makes the row of the /mcp address.
	await page.request.get("/api/auth/jwks");
	await pool.query(
		`INSERT INTO oauth_client (id, client_id, name, redirect_uris, token_endpoint_auth_method, grant_types, response_types, scopes, application_type)
		 VALUES ($1, $1, $3, $2, 'none', '{authorization_code,refresh_token}', '{code}', '{journal:read,offline_access}', 'native')`,
		[id, [RETURNS_TO], TOOL_NAME],
	);
	await pool.query(
		"INSERT INTO oauth_client_resource (id, client_id, resource_id) VALUES ($1, $1, $2)",
		[id, RESOURCE],
	);
	return id;
}

function connectAddress(clientId: string, verifier: string) {
	const search = new URLSearchParams({
		response_type: "code",
		client_id: clientId,
		redirect_uri: RETURNS_TO,
		scope: "journal:read offline_access",
		// The router reads this as a number, and it must come back as it was.
		state: "1e5",
		code_challenge: createHash("sha256").update(verifier).digest("base64url"),
		code_challenge_method: "S256",
		resource: RESOURCE,
	});
	return `/api/auth/oauth2/authorize?${search}`;
}

/** Opens the page as the AI tool does, and gives the address that the tool gets back. */
async function startConnection(page: Page, clientId: string) {
	const verifier = randomBytes(32).toString("base64url");
	const answer = new Promise<URL>((resolve) => {
		void page.route(`${RETURNS_TO}*`, (route) => {
			resolve(new URL(route.request().url()));
			return route.fulfill({ body: "The tool has the answer." });
		});
	});
	await open(page, connectAddress(clientId, verifier));
	return { verifier, answer };
}

const callTool = (
	request: APIRequestContext,
	token: string,
	name: string,
	question: object = {},
) =>
	request.post("/mcp", {
		headers: {
			authorization: `Bearer ${token}`,
			accept: "application/json, text/event-stream",
			"mcp-protocol-version": "2025-06-18",
		},
		data: {
			jsonrpc: "2.0",
			id: 1,
			method: "tools/call",
			params: { name, arguments: question },
		},
	});

test("a trader signs in, chooses an account, and ends the connection of an AI tool", async ({
	page,
	// The tool has no cookie of the browser.
	request,
}) => {
	const clientId = await addTool(page);
	const { verifier, answer } = await startConnection(page, clientId);

	await expect(page).toHaveURL(/\/sign-in\?next=/);
	await page.getByLabel("Email").fill(SeedUser.Alice);
	await page.getByLabel("Password", { exact: true }).fill(SEED_PASSWORD);
	await page.getByRole("button", { name: "Sign in", exact: true }).click();

	await expect(
		page.getByRole("heading", { name: `Let ${TOOL_NAME} read your journal?` }),
	).toBeVisible();
	await expect(
		page.getByText(/“Hide amounts” does not hide them/),
	).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Choose an account" }),
	).toBeDisabled();
	await page.getByLabel("Prop Challenge").check();
	const notes = page.getByLabel("Also let it read the notes of my trades");
	await expect(notes).not.toBeChecked();
	await expect(page.getByText(/^Your notes, screenshots/)).toBeVisible();
	await notes.check();
	await expect(page.getByText(/^Your screenshots/)).toBeVisible();
	await page.getByRole("button", { name: "Allow reading" }).click();

	const { searchParams } = await answer;
	expect(searchParams.get("state")).toBe("1e5");
	const tokens = await request.post("/api/auth/oauth2/token", {
		form: {
			grant_type: "authorization_code",
			code: searchParams.get("code") ?? "",
			code_verifier: verifier,
			client_id: clientId,
			redirect_uri: RETURNS_TO,
			resource: RESOURCE,
		},
	});
	expect(tokens.ok(), await tokens.text()).toBe(true);
	const { access_token: token } = await tokens.json();
	const accounts = await callTool(request, token, "list_accounts");
	expect(accounts.status()).toBe(200);
	const text = await accounts.text();
	expect(text).toContain("Prop Challenge");
	expect(text).not.toContain("Main USD");
	const check = await callTool(request, token, "check_trade", {
		symbol: "EURUSD",
		side: "LONG",
		entryPrice: 1.1,
		stop: 1.09,
		size: 0.1,
	});
	expect(check.status()).toBe(200);
	expect(await check.text()).toContain(
		"They cannot stop orders at your broker",
	);

	await open(page, "/settings/data");
	const section = page.getByRole("region", { name: "AI tools" });
	await expect(section.getByText(RESOURCE)).toBeVisible();
	const row = section.getByRole("listitem").filter({ hasText: TOOL_NAME });
	await expect(
		row.getByText("Reads Prop Challenge, with your notes"),
	).toBeVisible();
	await expect(row.getByText(/^Last used /)).toBeVisible();
	await row
		.getByRole("button", { name: `End the connection of ${TOOL_NAME}` })
		.click();
	await expect(row).toHaveCount(0);
	const refused = await callTool(request, token, "list_accounts");
	expect(refused.status()).toBe(401);
});

test("a trader refuses an AI tool, and an old request opens no choice", async ({
	page,
}) => {
	// Other tests add accounts to the seed users at the same time.
	const signUp = await page.request.post("/api/auth/sign-up/email", {
		data: {
			name: "AI Fixture",
			email: `ai-${randomUUID()}@jottrade.test`,
			password: SEED_PASSWORD,
		},
	});
	expect(signUp.ok()).toBe(true);
	const { answer } = await startConnection(page, await addTool(page));
	// One account needs no choice.
	const accounts = page
		.getByRole("group", { name: "Which accounts can it read?" })
		.getByRole("checkbox");
	await expect(accounts).toHaveCount(1);
	await expect(accounts).toBeChecked();
	await expect(
		page.getByLabel("Also let it read the notes of my trades"),
	).not.toBeChecked();
	await page.getByRole("button", { name: "Cancel" }).click();
	const { searchParams } = await answer;
	expect(searchParams.get("error")).toBe("access_denied");
	expect(searchParams.has("code")).toBe(false);

	// With a session, the sign-in page goes on to the page of the trader.
	for (const path of ["/sign-in", "/connect?request=b2xk"]) {
		const response = await page.request.get(path);
		expect(response.headers()["content-security-policy"], path).toBe(
			"frame-ancestors 'none'",
		);
	}
	await open(page, "/connect?request=b2xk");
	await expect(
		page.getByRole("heading", { name: "This request is too old" }),
	).toBeVisible();
});

test("an address of this app cannot agree in place of the trader", async ({
	page,
}) => {
	await signIn(page, SeedUser.Bob);
	for (const path of ["/oauth2/consent", "/oauth2/register", "/token"]) {
		const response = await page.request.post(`/api/auth${path}`, { data: {} });
		expect(response.status(), path).toBe(404);
	}
});

for (const { state, url } of [
	{ state: "without AI_CONNECTIONS", url: process.env.VERIFY_BARE_URL },
	{ state: "with AI_CONNECTIONS=off", url: process.env.VERIFY_CLOSED_URL },
])
	test.describe(`a server ${state}`, () => {
		test.use({ baseURL: url });

		test("has no address for AI tools, and nothing in Settings", async ({
			page,
		}) => {
			const statuses = await Promise.all(
				[
					"/mcp",
					"/.well-known/oauth-protected-resource/mcp",
					"/.well-known/oauth-authorization-server/api/auth",
					"/api/auth/oauth2/authorize",
					"/api/auth/jwks",
				].map(async (path) => (await page.request.get(path)).status()),
			);
			expect(new Set(statuses)).toEqual(new Set([404]));

			await signIn(page, SeedUser.Sam);
			await open(page, "/settings/data");
			await expect(
				page.getByRole("heading", { name: "Full archive" }),
			).toBeVisible();
			await expect(page.getByText("AI tools")).toHaveCount(0);
		});
	});
