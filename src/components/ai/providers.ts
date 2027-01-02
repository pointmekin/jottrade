type Step = {
	does: string;
	/** A page of the AI tool where the step happens. */
	opens?: { url: string; name: string };
	/** What the trader copies. */
	copies?: string;
};

type Provider = {
	id: string;
	name: string;
	steps: (address: string) => Step[];
	/** The company of the tool calls the server, so a server at home is out of its reach. */
	isInCloud?: boolean;
};

const SIGN_IN = "Sign in to JotTrade and pick your accounts";

export const PROVIDERS: Provider[] = [
	{
		id: "claude-code",
		name: "Claude Code",
		steps: (address) => [
			{
				does: "Add JotTrade",
				copies: `claude mcp add --scope user --transport http jottrade ${address}`,
			},
			{ does: SIGN_IN, copies: "claude mcp login jottrade" },
		],
	},
	{
		id: "claude",
		name: "Claude.ai",
		isInCloud: true,
		steps: (address) => [
			{
				does: "Click Add, then Add custom connector",
				opens: {
					url: "https://claude.ai/customize/connectors",
					name: "Open Connectors",
				},
			},
			{ does: "Paste this address", copies: address },
			{ does: `Click Connect. ${SIGN_IN}` },
		],
	},
	{
		id: "chatgpt",
		name: "ChatGPT",
		isInCloud: true,
		steps: (address) => [
			{
				does: "Click the plus button, then Add custom MCP server",
				opens: { url: "https://chatgpt.com/plugins", name: "Open Plugins" },
			},
			{ does: "Name it JotTrade and paste this address", copies: address },
			{ does: `Click Create as a plugin. ${SIGN_IN}` },
		],
	},
	{
		id: "codex",
		name: "Codex",
		steps: (address) => [
			{
				does: "Add JotTrade",
				copies: `codex mcp add jottrade --url ${address}`,
			},
			{ does: SIGN_IN, copies: "codex mcp login jottrade" },
		],
	},
	{
		id: "opencode",
		name: "OpenCode",
		steps: (address) => [
			{
				does: "Add JotTrade to opencode.json",
				copies: `{
  "mcp": {
    "jottrade": {
      "type": "remote",
      "url": "${address}"
    }
  }
}`,
			},
			{ does: SIGN_IN, copies: "opencode mcp auth jottrade" },
		],
	},
	{
		id: "other",
		name: "Other",
		steps: (address) => [
			{
				does: "Add a remote MCP server with this address",
				copies: address,
			},
			{ does: `${SIGN_IN} when your browser opens` },
		],
	},
];
