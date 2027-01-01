import type { AiConnection } from "@/ai/connections";

/** What `check_trade` needs. */
export const PLAN = {
	symbol: "EURUSD",
	side: "LONG",
	entryPrice: 1.1,
	size: 0.1,
};

/** The answer can be JSON or one server-sent event. */
export async function readMcp(response: Response) {
	const text = await response.text();
	const line = text.split("\n").find((part) => part.startsWith("data: "));
	return JSON.parse(line?.slice("data: ".length) ?? text);
}

/** A request after the check of the token, for a test that does not sign in. */
export async function askServer(
	connection: AiConnection,
	method: string,
	params: object = {},
) {
	const { answerRequest } = await import("@/ai/server");
	const response = await answerRequest(
		new Request("https://jottrade.test/mcp", {
			method: "POST",
			headers: {
				"content-type": "application/json",
				accept: "application/json, text/event-stream",
				"mcp-protocol-version": "2025-06-18",
			},
			body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
		}),
		connection,
	);
	return (await readMcp(response)).result;
}

/** What a tool needs more than the account. `check_trade` refuses an input that it does not know. */
export const needsOf = (name: string, trade: number) =>
	name === "check_trade" ? PLAN : { trade };
