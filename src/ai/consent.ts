import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { and, asc, desc, eq } from "drizzle-orm";
import { agreeFor } from "@/ai/auth-plugins";
import { createConnection, endConnection } from "@/ai/connections";
import { db } from "@/db";
import { accountInUse } from "@/db/portfolios";
import { oauthClient, portfolios } from "@/db/schema";
import {
	type ConnectChoice,
	type ConnectRequest,
	decodeRequest,
	REQUEST_OLD,
	siteOf,
	toolName,
} from "@/lib/ai-connection";
import { auth } from "@/lib/auth";
import { DEFAULT_CURRENCY } from "@/lib/currency";
import { serverSetup } from "@/lib/server-setup";

/** The request that Better Auth signed for the AI tool. Null when it is too old or changed. */
async function readTool(request: string) {
	if (!serverSetup.aiConnections) return null;
	const query = decodeRequest(request);
	const { secret } = await auth.$context;
	if (!(await verifyOAuthQueryParams(query, secret))) return null;
	const search = new URLSearchParams(query);
	const clientId = search.get("client_id") ?? "";
	const [client] = await db
		.select({ name: oauthClient.name })
		.from(oauthClient)
		.where(eq(oauthClient.clientId, clientId));
	if (!client) return null;
	return {
		query,
		clientId,
		name: toolName(client.name, clientId),
		returnsTo: search.get("redirect_uri") ?? "",
	};
}

async function requireTool(request: string) {
	const tool = await readTool(request);
	if (!tool) throw new Error(REQUEST_OLD);
	return tool;
}

export async function readConnectRequest(
	userId: string,
	request: string,
): Promise<ConnectRequest | null> {
	const tool = await readTool(request);
	if (!tool) return null;
	const accounts = await db
		.select({
			id: portfolios.id,
			name: portfolios.name,
			currency: portfolios.currency,
		})
		.from(portfolios)
		// An AI tool must not read invented trades as real ones.
		.where(
			and(
				eq(portfolios.userId, userId),
				eq(portfolios.isSample, false),
				accountInUse,
			),
		)
		.orderBy(desc(portfolios.isDefault), asc(portfolios.id));
	return {
		name: tool.name,
		site: siteOf(tool.clientId),
		returnsTo: tool.returnsTo,
		accounts: accounts.map((account) => ({
			...account,
			currency: account.currency ?? DEFAULT_CURRENCY,
		})),
	};
}

async function answer(query: string, accept: boolean) {
	const { url } = await auth.api.oauth2Consent({
		body: { accept, oauth_query: query },
		headers: getRequestHeaders(),
	});
	return url;
}

/** Gives the address that takes the trader back to the AI tool. */
export async function allowConnection(
	userId: string,
	{ request, accountIds, timeZone, readsNotes }: ConnectChoice,
) {
	const { query, clientId, name } = await requireTool(request);
	const id = await createConnection({
		userId,
		clientId,
		name,
		timeZone,
		accountIds,
		readsNotes,
	});
	try {
		const url = await agreeFor(id, () => answer(query, true));
		if (!new URL(url).searchParams.has("code")) throw new Error(REQUEST_OLD);
		return url;
	} catch (error) {
		await endConnection(userId, id);
		throw error;
	}
}

export async function refuseConnection(request: string) {
	const { query } = await requireTool(request);
	return answer(query, false);
}
