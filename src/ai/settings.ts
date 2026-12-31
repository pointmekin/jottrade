export const READ_SCOPE = "journal:read";

/** The claim of the access token that names the connection. */
export const CONNECTION_CLAIM = "jottrade_connection";

const appOrigin = () => new URL(process.env.BETTER_AUTH_URL ?? "").origin;

/** The address that the trader gives to an AI tool. */
export const mcpAddress = () => `${appOrigin()}/mcp`;

export const mcpMetadataAddress = () =>
	`${appOrigin()}/.well-known/oauth-protected-resource/mcp`;
