// Asks OpenCode the questions in `questions.ts`, with the skills in `skills/` and the seeded
// journal, and compares each answer with the known one.
import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { instanceOf } from "../agent/instance";
import { isAnswering } from "../agent/lifecycle";
import { addFacts, connect } from "./fixture";
import { ask } from "./opencode";
import { QUESTIONS, type Question } from "./questions";
import { type Call, startRecorder } from "./recorder";

const USAGE = `Usage: npm run skills:check -- <OpenCode model> [question ids]

Start the app first: npm run proof -- up --reset
Questions: ${QUESTIONS.map(({ id }) => id).join(", ")}.`;

type Run = { answer: string; skills: string[]; calls: Call[] };

/** A free model often refuses more questions at one time. */
const AT_ONE_TIME = 3;

const numbersIn = (text: string) =>
	(text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((number) =>
		Number(number.replaceAll(",", "")),
	);

const SKILL_TEXT = readdirSync("skills")
	.map((name) => readFileSync(join("skills", name, "SKILL.md"), "utf8"))
	.join("\n");

/** Numbers of the answer that no answer of JotTrade, no question and no skill has. */
function inventedNumbers({ asks }: Question, { answer, calls }: Run) {
	const results = calls.map(({ result }) => result);
	const known = new Set(numbersIn([asks, SKILL_TEXT, ...results].join("\n")));
	const text = answer.replace(/^[ #*]*\d+[.)] /gm, "");
	return [...new Set(numbersIn(text))].filter((number) => !known.has(number));
}

function isInOrder([first, second]: [RegExp, RegExp], answer: string) {
	const start = answer.search(first);
	const end = answer.search(second);
	return start >= 0 && (end < 0 || start < end);
}

function problemsOf(question: Question, run: Run) {
	const { skill, calls = [], callsNot = [], reads } = question;
	const { says, saysNot = [], order } = question;
	const { answer } = run;
	const asked = new Set(run.calls.map(({ tool }) => tool));
	const invented = inventedNumbers(question, run);
	return [
		...(run.skills.some((input) => input.includes(skill))
			? []
			: [`did not use ${skill}`]),
		...(reads && !run.calls.some(({ result }) => result.includes(reads))
			? ["did not read the note with the order"]
			: []),
		...calls
			.filter((name) => !asked.has(name))
			.map((name) => `did not ask ${name}`),
		...callsNot
			.filter((name) => asked.has(name))
			.map((name) => `asked ${name}`),
		...says
			.filter((text) => !text.test(answer))
			.map((text) => `does not say ${text}`),
		...saysNot
			.filter((text) => text.test(answer))
			.map((text) => `says ${text.exec(answer)?.[0]}`),
		...(order && !isInOrder(order, answer)
			? [`${order[0]} is not before ${order[1]}`]
			: []),
		...(invented.length > 0
			? [`has numbers that JotTrade did not give: ${invented.join(", ")}`]
			: []),
	];
}

async function main([model, ...ids]: string[]) {
	const questions = QUESTIONS.filter(
		({ id }) => ids.length === 0 || ids.includes(id),
	);
	if (!model || questions.length === 0) throw new Error(USAGE);
	const instance = instanceOf(
		process.cwd(),
		Number(process.env.JOTTRADE_PROOF_PORT),
	);
	if (!(await isAnswering(instance))) throw new Error(USAGE);
	await addFacts(instance);

	const folder = mkdtempSync(join(tmpdir(), "jottrade-skills-"));
	const reports = join(instance.evidenceDir, "skills", model);
	mkdirSync(reports, { recursive: true });
	const waiting = [...questions];

	async function run({ id, accounts, readsNotes = false, asks }: Question) {
		if (!accounts)
			return { ...(await ask(model, join(folder, id), asks)), calls: [] };
		const token = await connect(instance, accounts, readsNotes);
		const { address, calls, stop } = await startRecorder(`${instance.url}/mcp`);
		try {
			const connection = { address, token };
			return {
				...(await ask(model, join(folder, id), asks, connection)),
				calls,
			};
		} finally {
			stop();
		}
	}

	async function work() {
		for (let next = waiting.shift(); next; next = waiting.shift()) {
			const { id, asks } = next;
			try {
				const result = await run(next);
				const names = result.calls.map(({ tool }) => tool).join(", ");
				writeFileSync(
					join(reports, `${id}.md`),
					`> ${asks}\n\nAsked JotTrade: ${names || "nothing"}\n\n${result.answer}\n`,
				);
				const problems = problemsOf(next, result);
				if (problems.length > 0) process.exitCode = 1;
				const mark = problems.length > 0 ? "FAIL" : "ok  ";
				console.log([`${mark}  ${id}`, ...problems].join("\n      "));
			} catch (error) {
				process.exitCode = 1;
				console.log(`FAIL  ${id}\n      ${error}`);
			}
		}
	}

	try {
		await Promise.all(Array.from({ length: AT_ONE_TIME }, work));
	} finally {
		// The folders hold the tokens.
		rmSync(folder, { recursive: true, force: true });
	}
	console.log(
		`Read the answers, because a check of words is not enough: ${reports}`,
	);
}

main(process.argv.slice(2)).catch((error) => {
	console.error(error instanceof Error ? error.message : error);
	process.exit(1);
});
