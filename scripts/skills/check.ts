// Asks a real AI tool the questions in `questions.ts`, with the skills in `skills/` and the seeded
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
import { AI_TOOLS, ask, type Run } from "./ai-tools";
import { addFacts, connect } from "./fixture";
import { QUESTIONS, type Question } from "./questions";

const USAGE = `Usage: npm run skills:check -- <${Object.keys(AI_TOOLS).join("|")}> <model> [question ids]

Start the app first: npm run proof -- up --reset
Questions: ${QUESTIONS.map(({ id }) => id).join(", ")}.`;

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
function inventedNumbers({ asks }: Question, { answer, results }: Run) {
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
	const { calls = [], callsNot = [], says, saysNot = [], order } = question;
	const { answer } = run;
	const invented = inventedNumbers(question, run);
	return [
		...(run.calls.some((name) => name.startsWith("skill:"))
			? []
			: ["used no skill"]),
		...calls
			.filter((name) => !run.calls.includes(name))
			.map((name) => `did not ask ${name}`),
		...callsNot
			.filter((name) => run.calls.includes(name))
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

async function main([toolName, model, ...ids]: string[]) {
	const tool = AI_TOOLS[toolName];
	const questions = QUESTIONS.filter(
		({ id }) => ids.length === 0 || ids.includes(id),
	);
	if (!tool || !model || questions.length === 0) throw new Error(USAGE);
	const instance = instanceOf(
		process.cwd(),
		Number(process.env.JOTTRADE_PROOF_PORT),
	);
	if (!(await isAnswering(instance))) throw new Error(USAGE);
	await addFacts(instance);

	const folder = mkdtempSync(join(tmpdir(), "jottrade-skills-"));
	const reports = join(instance.evidenceDir, "skills", toolName, model);
	mkdirSync(reports, { recursive: true });
	const waiting = [...questions];

	async function work() {
		for (let next = waiting.shift(); next; next = waiting.shift()) {
			const { id, accounts, readsNotes = false, asks } = next;
			try {
				const connection = accounts && {
					address: `${instance.url}/mcp`,
					token: await connect(instance, accounts, readsNotes),
				};
				const run = await ask(tool, model, join(folder, id), asks, connection);
				writeFileSync(
					join(reports, `${id}.md`),
					`> ${asks}\n\nAsked: ${run.calls.join(", ")}\n\n${run.answer}\n`,
				);
				const problems = problemsOf(next, run);
				if (problems.length > 0) process.exitCode = 1;
				console.log(
					[
						problems.length > 0 ? `FAIL  ${id}` : `ok    ${id}`,
						...problems,
					].join("\n      "),
				);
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
