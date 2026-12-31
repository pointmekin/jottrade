export const READ_SCOPE = "journal:read";

/** The claim of the access token that names the connection. */
export const CONNECTION_CLAIM = "jottrade_connection";

// `readAiConnections` checks this address first, and turns the feature off without a good one.
// react-doctor-disable-next-line react-doctor/no-unguarded-throwing-parse-call
const appOrigin = () => new URL(process.env.BETTER_AUTH_URL ?? "").origin;

/** The address that the trader gives to an AI tool. */
export const mcpAddress = () => `${appOrigin()}/mcp`;

export const mcpMetadataAddress = () =>
	`${appOrigin()}/.well-known/oauth-protected-resource/mcp`;
