import { createHash, randomBytes } from "node:crypto";
import { allowConnection } from "@/ai/consent";
import { handleMcp } from "@/ai/handler";
import { mcpAddress } from "@/ai/settings";
import { encodeRequest } from "@/lib/ai-connection";
import { auth } from "@/lib/auth";

export const TOOL_ID = "https://tool.example/oauth/client.json";
const RETURNS_TO = "http://127.0.0.1:4999/callback";

/** The document that the site of an AI tool publishes. A test gives it in place of the network. */
export const toolDocument = {
	client_id: TOOL_ID,
	client_name: "Invented Tool",
	redirect_uris: [RETURNS_TO],
	grant_types: ["authorization_code", "refresh_token"],
	response_types: ["code"],
	token_endpoint_auth_method: "none",
};

const authAddress = (path: string) =>
	new URL(`/api/auth${path}`, mcpAddress()).href;

export type Tokens = { access_token: string; refresh_token: string };

/** The steps of an AI tool up to the page of the trader. Gives the signed request of that page. */
export async function askToConnect(cookie: string) {
	const verifier = randomBytes(32).toString("base64url");
	const search = new URLSearchParams({
		response_type: "code",
		client_id: TOOL_ID,
		redirect_uri: RETURNS_TO,
		scope: "journal:read offline_access",
		state: "invented-state",
		code_challenge: createHash("sha256").update(verifier).digest("base64url"),
		code_challenge_method: "S256",
		resource: mcpAddress(),
	});
	const response = await auth.handler(
		new Request(`${authAddress("/oauth2/authorize")}?${search}`, {
			headers: { cookie },
		}),
	);
	const page = new URL(response.headers.get("location") ?? "", mcpAddress());
	return { page, request: encodeRequest(page.search.slice(1)), verifier };
}

export const postToken = (body: Record<string, string>) =>
	auth.handler(
		new Request(authAddress("/oauth2/token"), {
			method: "POST",
			headers: { "content-type": "application/x-www-form-urlencoded" },
			body: new URLSearchParams({
				client_id: TOOL_ID,
				resource: mcpAddress(),
				...body,
			}),
		}),
	);

export const refresh = ({ refresh_token }: Tokens) =>
	postToken({ grant_type: "refresh_token", refresh_token });

/** The whole sign-in of an AI tool. `cookie` must also be in the mocked request headers. */
export async function connectTool(
	{ userId, cookie }: { userId: string; cookie: string },
	accountIds: number[],
	readsNotes = false,
): Promise<Tokens> {
	const { request, verifier } = await askToConnect(cookie);
	const url = await allowConnection(userId, {
		request,
		accountIds,
		timeZone: "UTC",
		readsNotes,
	});
	const response = await postToken({
		grant_type: "authorization_code",
		code: new URL(url).searchParams.get("code") ?? "",
		code_verifier: verifier,
		redirect_uri: RETURNS_TO,
	});
	if (!response.ok) throw new Error(await response.text());
	return response.json();
}

export const callMcp = (token: string, method: string, params: object = {}) =>
	handleMcp(
		new Request(mcpAddress(), {
			method: "POST",
			headers: {
				authorization: `Bearer ${token}`,
				"content-type": "application/json",
				accept: "application/json, text/event-stream",
				"mcp-protocol-version": "2025-06-18",
			},
			body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
		}),
	);

/** The answer can be JSON or one server-sent event. */
export async function readMcp(response: Response) {
	const text = await response.text();
	const line = text.split("\n").find((part) => part.startsWith("data: "));
	return JSON.parse(line?.slice("data: ".length) ?? text);
}

export async function callTool(
	{ access_token }: Tokens,
	name: string,
	args: object = {},
) {
	const response = await callMcp(access_token, "tools/call", {
		name,
		arguments: args,
	});
	const { result } = await readMcp(response);
	const [{ text }] = result.content;
	return { isError: result.isError === true, text: text as string };
}

export async function askTool(tokens: Tokens, name: string, args?: object) {
	const { isError, text } = await callTool(tokens, name, args);
	if (isError) throw new Error(text);
	return JSON.parse(text);
}

/** Each tool that reads one account. Only `get_trade` needs more than the account. */
export const accountTools = (trade: number): [string, object][] => [
	["get_today", {}],
	["get_performance", {}],
	["get_open_risk", {}],
	["search_trades", {}],
	["get_trade", { trade }],
	["get_habits", {}],
	["get_rule_results", {}],
];
