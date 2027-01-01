import { spawn } from "node:child_process";
import { cpSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export type Connection = { address: string; token: string };

/** The fields that matter here, of a part of an OpenCode event. */
type Part = {
	type: string;
	text?: string;
	tool?: string;
	state?: { input?: Record<string, unknown> };
};

type Event = { type: string; error?: unknown; part?: Part };

const settingsFor = (connection?: Connection) => ({
	permission: { bash: "deny", edit: "deny" },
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

function readRun(events: Event[]) {
	const failed = events.find(({ type }) => type === "error");
	if (failed) throw new Error(JSON.stringify(failed.error).slice(0, 300));
	const parts = events.flatMap(({ part }) => part ?? []);
	return {
		answer: parts
			.filter(({ type }) => type === "text")
			.map(({ text }) => text)
			.join("\n"),
		skills: parts
			.filter(({ tool }) => tool === "skill")
			.map(({ state }) => JSON.stringify(state?.input)),
	};
}

const MOST_MS = 5 * 60_000;

function outputOf(args: string[], cwd: string) {
	return new Promise<string>((resolve, reject) => {
		const child = spawn(process.env.OPENCODE_BIN || "opencode", args, {
			cwd,
			// The settings, skills and sign-ins of the person must not change the result or be used.
			env: {
				...process.env,
				HOME: cwd,
				XDG_CONFIG_HOME: join(cwd, "config"),
				XDG_DATA_HOME: join(cwd, "data"),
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
		child.once("close", (code, signal) =>
			out
				? resolve(out)
				: reject(
						new Error(
							errors.slice(-500) || `No output, exit ${code ?? signal}.`,
						),
					),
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
