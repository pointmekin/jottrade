import { Command } from "cmdk";
import { type KeyboardEvent, useEffect, useRef } from "react";
import {
	FindInput,
	ListeningStatus,
} from "@/components/command-palette/find-input";
import {
	CommandResults,
	CommandRow,
	RetryRow,
	TradeResults,
} from "@/components/command-palette/find-results";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { isMoveKey, NO_ROW, useChosenRow } from "@/hooks/use-chosen-row";
import { FindStatus, useFindTrades } from "@/hooks/use-find-trades";
import { useGeminiIntent } from "@/hooks/use-gemini-intent";
import { useServerSetup } from "@/hooks/use-server-setup";
import { useSpeechInput } from "@/hooks/use-speech-input";
import { matchCommands } from "@/lib/commands/matcher";
import { type CommandCandidate, isWriteIntent } from "@/lib/commands/types";
import { type FoundTrades, RETRY_ROW, tradeRow } from "@/lib/find-trades";

/** Below this, a local match is a guess, so offer the Gemini fallback. */
const LOCAL_CONFIDENCE_THRESHOLD = 0.9;

function firstRow(
	status: FindStatus,
	found: FoundTrades | undefined,
	commands: CommandCandidate[],
) {
	if (commands[0]?.isComplete) return commands[0].id;
	if (status === FindStatus.Searching) return NO_ROW;
	if (status === FindStatus.Failed) return RETRY_ROW;
	const trade = found?.trades[0];
	return trade ? tradeRow(trade.id) : (commands[0]?.id ?? NO_ROW);
}

/** One unclear word is most likely a search, so Gemini waits until no trade matches it. */
function canAskGemini(
	text: string,
	{ status, found }: ReturnType<typeof useFindTrades>,
	commands: CommandCandidate[],
) {
	if (!text || (commands[0]?.confidence ?? 0) >= LOCAL_CONFIDENCE_THRESHOLD)
		return false;
	return (
		/\s/.test(text) ||
		(status !== FindStatus.Searching && !found?.trades.length)
	);
}

export function FindPanel({
	query,
	onQueryChange,
	onChoose,
	onOpenTrade,
	onShowSymbol,
}: {
	query: string;
	onQueryChange: (query: string) => void;
	onChoose: (candidate: CommandCandidate) => void;
	onOpenTrade: (tradeId: number) => void;
	onShowSymbol: (symbol: string) => void;
}) {
	const text = query.trim();
	const find = useFindTrades(query);
	const gemini = useGeminiIntent(onChoose);
	const setup = useServerSetup();
	const commands = matchCommands(query);
	const lead = commands[0]?.isComplete ? commands[0] : undefined;
	const chosen = useChosenRow(firstRow(find.status, find.found, commands));
	const pendingEnter = useRef(0);
	// Enter that waits for results must do nothing after the panel closes.
	useEffect(
		() => () => {
			pendingEnter.current++;
		},
		[],
	);
	const changeQuery = (next: string) => {
		pendingEnter.current++;
		chosen.reset();
		gemini.cancel();
		onQueryChange(next);
	};
	const speech = useSpeechInput(changeQuery);
	/** Enter before the results are there opens the first result, but never a form that logs something. */
	const openFirst = async () => {
		const id = ++pendingEnter.current;
		const results = await find.load().catch(() => undefined);
		if (id !== pendingEnter.current || !results) return;
		const [trade] = results.trades;
		if (trade) onOpenTrade(trade.id);
		else if (commands[0] && !isWriteIntent(commands[0].intent))
			onChoose(commands[0]);
	};
	const handleKeyDown = (event: KeyboardEvent) => {
		if (isMoveKey(event)) {
			pendingEnter.current++;
			chosen.moveByKey();
		}
		const isWaiting =
			chosen.value === NO_ROW &&
			find.status === FindStatus.Searching &&
			!gemini.isInterpreting;
		if (event.key === "Enter" && !event.nativeEvent.isComposing && isWaiting) {
			event.preventDefault();
			void openFirst();
		}
	};
	const error = gemini.error ?? speech.error;

	return (
		<Command
			{...chosen.commandProps}
			shouldFilter={false}
			onKeyDown={handleKeyDown}
			className="flex min-h-0 flex-col"
		>
			<FindInput
				query={query}
				onQueryChange={(next) => {
					speech.clearError();
					changeQuery(next);
				}}
				speech={speech}
				isDisabled={gemini.isInterpreting}
			/>
			{speech.listening && <ListeningStatus interim={speech.interim} />}
			<Command.List className="max-h-[min(28rem,60dvh)] scroll-py-2 overflow-x-hidden overflow-y-auto pt-1.5 pb-2">
				{lead && (
					<CommandRow
						candidate={lead}
						disabled={gemini.isInterpreting}
						onSelect={() => onChoose(lead)}
					/>
				)}
				<TradeResults
					text={text}
					find={find}
					isQuiet={Boolean(lead)}
					isDisabled={gemini.isInterpreting}
					onOpenTrade={onOpenTrade}
					onShowSymbol={onShowSymbol}
				/>
				{find.status === FindStatus.Failed && (
					<RetryRow
						onSelect={() => {
							chosen.reset();
							find.retry();
						}}
					/>
				)}
				<CommandResults
					commands={lead ? commands.slice(1) : commands}
					canInterpret={
						Boolean(setup?.gemini) && canAskGemini(text, find, commands)
					}
					isInterpreting={gemini.isInterpreting}
					onChoose={onChoose}
					onInterpret={() => {
						pendingEnter.current++;
						void gemini.interpret(text);
					}}
				/>
			</Command.List>
			{error && (
				<p role="alert" className="border-t px-4 py-2 text-sm text-warning">
					{error}
				</p>
			)}
			<FindHints />
		</Command>
	);
}

function FindHints() {
	return (
		<div className="flex h-[34px] shrink-0 items-center gap-4 border-t px-4 text-xs text-faint max-sm:hidden">
			<span className="flex items-center gap-1.5">
				<KbdGroup>
					<Kbd>↑</Kbd>
					<Kbd>↓</Kbd>
				</KbdGroup>
				move
			</span>
			<span className="flex items-center gap-1.5">
				<Kbd>Enter</Kbd>
				open
			</span>
			<span className="flex items-center gap-1.5">
				<Kbd>Esc</Kbd>
				close
			</span>
		</div>
	);
}
