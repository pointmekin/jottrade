import { parseAccountEntry } from "./parsers/account-entry";
import { parseTrade } from "./parsers/trade";
import { commandRegistry } from "./registry";
import {
	type CommandCandidate,
	IntentType,
	type RegisteredCommand,
} from "./types";

/** Below this, the letters only happen to be in the same order. */
const LOOSE_MATCH_FLOOR = 0.2;

function score(query: string, alias: string): number {
	if (query === alias) return 1;
	if (alias.startsWith(query))
		return 0.65 + (0.2 * query.length) / alias.length;
	if (alias.includes(query)) return 0.6;
	let index = 0;
	for (const char of alias) if (char === query[index]) index++;
	const loose = (0.4 * query.length) / alias.length;
	return index === query.length && loose >= LOOSE_MATCH_FLOOR ? loose : 0;
}

/**
 * One word can also be a search: "long", "dark" or "deposit" are in notes.
 * So one word is complete only when it names a page.
 */
function isCompleteCommand(
	query: string,
	{ aliases, intent }: RegisteredCommand,
) {
	return (
		aliases.includes(query) &&
		(intent.type === IntentType.Navigation || query.includes(" "))
	);
}
export function matchCommands(input: string): CommandCandidate[] {
	const query = input.trim().toLowerCase().replace(/\s+/g, " ");
	if (!query)
		return commandRegistry
			.filter((command) => !command.isSearchOnly)
			.map(({ aliases: _, ...command }) => ({ ...command, confidence: 0 }));
	const parsed = parseTrade(query) ?? parseAccountEntry(query);
	const matches: CommandCandidate[] = commandRegistry
		.map(({ aliases, ...command }) => ({
			...command,
			confidence: Math.max(...aliases.map((alias) => score(query, alias))),
			isComplete: isCompleteCommand(query, { aliases, ...command }),
		}))
		.filter((command) => command.confidence > 0 && command.id !== parsed?.id);
	if (parsed) matches.push(parsed);
	return matches.sort(
		(a, b) =>
			Number(b.isComplete ?? false) - Number(a.isComplete ?? false) ||
			b.confidence - a.confidence,
	);
}
