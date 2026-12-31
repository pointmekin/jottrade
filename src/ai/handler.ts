import { requireMcpAuth } from "@better-auth/mcp";
import { countRequest, REQUESTS_PER_MINUTE } from "@/ai/connections";
import { answerRequest } from "@/ai/server";
import {
	CONNECTION_CLAIM,
	mcpAddress,
	mcpMetadataAddress,
	READ_SCOPE,
} from "@/ai/settings";
import { auth } from "@/lib/auth";
import { serverSetup } from "@/lib/server-setup";

const refuse = (
	status: number,
	message: string,
	headers: Record<string, string>,
) =>
	Response.json(
		{ jsonrpc: "2.0", error: { code: -32000, message }, id: null },
		{ status, headers },
	);

/** The same challenge as for an old token, so the AI tool asks the trader to sign in again. */
const connectionEnded = () =>
	refuse(401, "The trader ended this connection in JotTrade.", {
		"www-authenticate": `Bearer error="invalid_token", resource_metadata="${mcpMetadataAddress()}"`,
	});

const tooMany = (retryAfter: number) =>
	refuse(
		429,
		`Too many requests: at most ${REQUESTS_PER_MINUTE} in a minute. Try again in ${retryAfter} seconds.`,
		{ "retry-after": String(retryAfter) },
	);

type Handler = (request: Request) => Promise<Response>;

function protectedHandler(): Handler {
	return requireMcpAuth(
		auth,
		async (request, { sub, [CONNECTION_CLAIM]: id }) => {
			// The signature of a token stays good for an hour, so only this row tells that the trader ended it.
			const connection =
				sub && typeof id === "string" && (await countRequest(sub, id));
			if (!connection) return connectionEnded();
			if (connection.requestCount > REQUESTS_PER_MINUTE)
				return tooMany(connection.retryAfter);
			return answerRequest(request, connection);
		},
		{ resource: mcpAddress(), requiredScopes: [READ_SCOPE] },
	);
}

const handler = serverSetup.aiConnections ? protectedHandler() : null;

export const handleMcp: Handler = async (request) =>
	handler ? handler(request) : new Response("Not Found", { status: 404 });
