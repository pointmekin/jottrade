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

/** The fields that matter here, of a part of an OpenCode event. */
type Part = {
	type: string;
	text?: string;
	tool?: string;
	state?: { input?: { name?: string }; output?: string; error?: string };
};

type Event = { type: string; error?: unknown; part?: Part };

const TOOL_PREFIX = "jottrade_";

const settingsFor = (connection?: Connection) => ({
	permission: { "*": "deny", skill: "allow", [`${TOOL_PREFIX}*`]: "allow" },
	mcp: connection
		? {
				jottrade: {
					type: "remote",
					url: connection.address,
					headers: { Authorization: `Bearer ${connection.token}` },
					oauth: false,
				},
			}
		: {},
});

function readRun(events: Event[]): Run {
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
			tool === "skill"
				? `skill:${state?.input?.name}`
				: tool.replace(TOOL_PREFIX, ""),
		),
		results: used
			.filter(({ tool }) => tool?.startsWith(TOOL_PREFIX))
			.map(({ state }) => String(state?.output ?? state?.error)),
	};
}

const MOST_MS = 5 * 60_000;

function outputOf(args: string[], cwd: string) {
	return new Promise<string>((resolve, reject) => {
		// eslint-disable-next-line sonarjs/no-os-command-from-path -- developer tooling: opencode comes from the developer's own PATH, as git does in instance.ts.
		const child = spawn("opencode", args, {
			cwd,
			// The own settings and skills of the person must not change the result.
			env: {
				...process.env,
				XDG_CONFIG_HOME: join(cwd, "config"),
				OPENCODE_DISABLE_CLAUDE_CODE: "1",
			},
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

/** Asks OpenCode one question in a new folder that has only the three skills and the connection. */
export async function ask(
	model: string,
	folder: string,
	question: string,
	connection?: Connection,
) {
	mkdirSync(join(folder, "config"), { recursive: true });
	cpSync("skills", join(folder, ".opencode/skills"), { recursive: true });
	writeFileSync(
		join(folder, "opencode.json"),
		JSON.stringify(settingsFor(connection)),
		{ mode: 0o600 },
	);
	const output = await outputOf(
		[
			...["run", "--standalone", "--archived", "--format", "json"],
			...["--model", model, question],
		],
		folder,
	);
	const events = output
		.split("\n")
		.filter((line) => line.startsWith("{"))
		.map((line) => JSON.parse(line) as Event);
	return readRun(events);
}
