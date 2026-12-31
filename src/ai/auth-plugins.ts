import { AsyncLocalStorage } from "node:async_hooks";
import { cimd } from "@better-auth/cimd";
import { fetchClientMetadataResource } from "@better-auth/cimd/node";
import { mcp } from "@better-auth/mcp";
import { APIError } from "better-auth/api";
import { jwt } from "better-auth/plugins";
import { hasConnection } from "@/ai/connections";
import { CONNECTION_CLAIM, mcpAddress, READ_SCOPE } from "@/ai/settings";
import { serverSetup } from "@/lib/server-setup";

/** It puts the long request of the AI tool in one search value, then opens the page. */
const CONNECT_ENTRY = "/api/connect";

const agreement = new AsyncLocalStorage<string>();

/** Runs the consent of Better Auth for one connection, so the tokens carry its id. */
export const agreeFor = <T>(connectionId: string, consent: () => Promise<T>) =>
	agreement.run(connectionId, consent);

/**
 * The endpoints of the plugins that no AI tool needs. The consent endpoint is here because a
 * direct call would agree without a choice of accounts. `src/ai/consent.ts` calls it in the process.
 */
export const CLOSED_AUTH_PATHS = [
	"/token",
	"/oauth2/consent",
	"/oauth2/continue",
	"/oauth2/introspect",
	"/oauth2/userinfo",
	"/oauth2/end-session",
	"/oauth2/end-session/confirm",
	"/oauth2/register",
	"/oauth2/create-client",
	"/oauth2/get-client",
	"/oauth2/public-client",
	"/oauth2/public-client-prelogin",
	"/oauth2/get-clients",
	"/oauth2/update-client",
	"/oauth2/client/rotate-secret",
	"/oauth2/client/rotate-keys",
	"/oauth2/delete-client",
	"/oauth2/get-consent",
	"/oauth2/get-consents",
	"/oauth2/update-consent",
	"/oauth2/delete-consent",
];

const connectionEnded = () =>
	new APIError("BAD_REQUEST", {
		error: "invalid_grant",
		error_description: "This connection was ended in JotTrade.",
	});

const plugins = () => [
	jwt({ disableSettingJwtHeader: true }),
	mcp({
		loginPage: CONNECT_ENTRY,
		consentPage: CONNECT_ENTRY,
		resource: mcpAddress(),
		scopes: [READ_SCOPE, "offline_access"],
		grantTypes: ["authorization_code", "refresh_token"],
		postLogin: {
			page: CONNECT_ENTRY,
			shouldRedirect: () => false,
			consentReferenceId: () => agreement.getStore(),
		},
		// It also runs for each refresh, so an ended connection gets no new token.
		customAccessTokenClaims: async ({ referenceId, user }) => {
			if (!referenceId || !user || !(await hasConnection(user.id, referenceId)))
				throw connectionEnded();
			return { [CONNECTION_CLAIM]: referenceId };
		},
	}),
	cimd({
		fetchClientMetadataResource,
		metadataProfile: "mcp-2026-07-28",
		// The site of the AI tool can be down for a moment. A connection must not end for that.
		metadataStaleIfError: "24h",
	}),
];

export const aiConnectionPlugins = serverSetup.aiConnections ? plugins() : [];
