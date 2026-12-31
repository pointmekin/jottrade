import { readFileSync } from "node:fs";
import { listChanges } from "./changes";
import { hasEvidence, uiFiles } from "./evidence";

const SHOWN_FILES = 5;

type PullRequestEvent = {
	pull_request?: { body: string | null; base: { sha: string } };
};

const eventPath = process.env.GITHUB_EVENT_PATH;
const event: PullRequestEvent = eventPath
	? JSON.parse(readFileSync(eventPath, "utf8"))
	: {};
if (!event.pull_request) {
	console.error("Run this script on a pull_request event in GitHub Actions.");
	process.exit(2);
}

const { body, base } = event.pull_request;
const files = uiFiles(listChanges(base.sha, process.cwd()));

if (files.length === 0) {
	console.log("No UI file changed.");
} else if (hasEvidence(body ?? "")) {
	console.log(
		`${files.length} UI files changed, and the description has evidence.`,
	);
} else {
	const rest = files.length - SHOWN_FILES;
	const names = files.slice(0, SHOWN_FILES).join(", ");
	const more = rest > 0 ? ` and ${rest} more` : "";
	const isBlocking = process.env.EVIDENCE_MODE === "block";
	console.log(
		`::${isBlocking ? "error" : "warning"} title=No pictures of the UI change::This pull request changes ${names}${more}. Add before and after pictures to the description, or a line "No visual change: <reason>". See "Evidence check" in docs/quality-gate.md.`,
	);
	if (isBlocking) process.exit(1);
}
