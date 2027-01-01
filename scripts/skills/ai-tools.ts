import { spawn } from "node:child_process";
import { cpSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** What one run of an AI tool gave. */
export type Run = {
	answer: string;
	/** The JotTrade tools and the skills that the model used. */
	calls: string[];
	/** The text of each JotTrade answer. */
	results: string[];
};

export type Connection = { address: string; token: string };

type AiTool = {
	/** The folder of the skills, in the folder of the run. */
	skills: string;
	settings: (connection?: Connection) => { file: string; content: object };
	command: (model: string, question: string) => [string, string[]];
	env?: (folder: string) => NodeJS.ProcessEnv;
	read: (events: Event[]) => Run;
};

/** The fields that matter here, of a part of OpenCode or a block of Claude Code. */
type Block = {
	type: string;
	id?: string;
	text?: string;
	tool?: string;
	state?: { input?: { name?: string }; output?: string; error?: string };
	name?: string;
	input?: { skill?: string };
	tool_use_id?: string;
	content?: unknown;
};

type Event = {
	type: string;
	error?: unknown;
	part?: Block;
	message?: { content?: Block[] | string };
	result?: string;
	is_error?: boolean;
};

const serverOf = ({ address, token }: Connection, type: string) => ({
	jottrade: {
		type,
		url: address,
		headers: { Authorization: `Bearer ${token}` },
	},
});

/** "jottrade_get_today" and "mcp__jottrade__get_today" are one tool. */
const plainName = (name: string) => name.replace(/^(?:mcp__)?jottrade_+/, "");
const isJotTrade = (name: string) => plainName(name) !== name;

const openCode: AiTool = {
	skills: ".opencode/skills",
	settings: (connection) => ({
		file: "opencode.json",
		content: {
			permission: {
				"*": "deny",
				skill: "allow",
				"jottrade_*": "allow",
			},
			mcp: connection
				? {
						jottrade: {
							...serverOf(connection, "remote").jottrade,
							oauth: false,
						},
					}
				: {},
		},
	}),
	command: (model, question) => [
		"opencode",
		[
			...["run", "--standalone", "--archived", "--format", "json"],
			...["--model", model, question],
		],
	],
	// The own settings and skills of the person must not change the result.
	env: (folder) => ({
		XDG_CONFIG_HOME: join(folder, "config"),
		OPENCODE_DISABLE_CLAUDE_CODE: "1",
	}),
	read: (events) => {
		const failed = events.find(({ type }) => type === "error");
		if (failed) throw new Error(JSON.stringify(failed.error).slice(0, 300));
		const parts = events.flatMap(({ part }) => part ?? []);
		const used = parts.filter(({ type }) => type === "tool");
		return {
			answer: parts
				.filter(({ type }) => type === "text")
				.map(({ text }) => text)
				.join("\n"),
			calls: used.map(({ tool = "", state }) =>
				tool === "skill" ? `skill:${state?.input?.name}` : plainName(tool),
			),
			results: used
				.filter(({ tool = "" }) => isJotTrade(tool))
				.map(({ state }) => String(state?.output ?? state?.error)),
		};
	},
};

const claudeCode: AiTool = {
	skills: ".claude/skills",
	settings: (connection) => ({
		file: "mcp.json",
		content: { mcpServers: connection ? serverOf(connection, "http") : {} },
	}),
	command: (model, question) => [
		"claude",
		[
			...["--print", question, "--model", model],
			...["--output-format", "stream-json", "--verbose"],
			...["--no-session-persistence", "--setting-sources", "project"],
			...["--strict-mcp-config", "--mcp-config", "mcp.json"],
			...["--tools", "Skill", "--allowedTools", "Skill,mcp__jottrade"],
		],
	],
	read: (events) => {
		const blocks = events.flatMap(({ message }) =>
			Array.isArray(message?.content) ? message.content : [],
		);
		const used = blocks.filter(({ type }) => type === "tool_use");
		const ids = new Set(
			used.filter(({ name = "" }) => isJotTrade(name)).map(({ id }) => id),
		);
		const last = events.find(({ type }) => type === "result");
		if (!last?.result || last.is_error)
			throw new Error(last?.result ?? "Claude Code gave no answer.");
		return {
			answer: last.result,
			calls: used.map(({ name = "", input }) =>
				name === "Skill" ? `skill:${input?.skill}` : plainName(name),
			),
			results: blocks
				.filter(
					({ type, tool_use_id }) =>
						type === "tool_result" && ids.has(tool_use_id),
				)
				.map(({ content }) =>
					typeof content === "string" ? content : JSON.stringify(content),
				),
		};
	},
};

export const AI_TOOLS: Record<string, AiTool> = {
	opencode: openCode,
	claude: claudeCode,
};

const MOST_MS = 5 * 60_000;

function outputOf(
	[command, args]: [string, string[]],
	cwd: string,
	env: NodeJS.ProcessEnv,
) {
	return new Promise<string>((resolve, reject) => {
		const child = spawn(command, args, {
			cwd,
			env: { ...process.env, ...env },
			stdio: ["ignore", "pipe", "pipe"],
			timeout: MOST_MS,
		});
		let out = "";
		let errors = "";
		child.stdout.on("data", (data) => {
			out += data;
		});
		child.stderr.on("data", (data) => {
			errors += data;
		});
		child.once("error", reject);
		child.once("close", () =>
			out
				? resolve(out)
				: reject(new Error(errors.slice(-500) || "No output.")),
		);
	});
}

/** Runs one question in a new folder that has only the three skills and the connection. */
export async function ask(
	tool: AiTool,
	model: string,
	folder: string,
	question: string,
	connection?: Connection,
) {
	mkdirSync(join(folder, "config"), { recursive: true });
	cpSync("skills", join(folder, tool.skills), { recursive: true });
	const { file, content } = tool.settings(connection);
	writeFileSync(join(folder, file), JSON.stringify(content), { mode: 0o600 });
	const output = await outputOf(
		tool.command(model, question),
		folder,
		tool.env?.(folder) ?? {},
	);
	const events = output
		.split("\n")
		.filter((line) => line.startsWith("{"))
		.map((line) => JSON.parse(line));
	return tool.read(events);
}
