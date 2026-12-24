import { Command } from "cmdk";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import {
	FindInput,
	ListeningStatus,
} from "@/components/command-palette/find-input";
import {
	CommandRow,
	GROUP_CLASS,
	InterpretRow,
	TradeResults,
	tradeValue,
} from "@/components/command-palette/find-results";
import { FindRow } from "@/components/command-palette/find-rows";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { FindStatus, useFindTrades } from "@/hooks/use-find-trades";
import { useSpeechInput } from "@/hooks/use-speech-input";
import { toCommandCandidate } from "@/lib/commands/intent-schema";
import { matchCommands } from "@/lib/commands/matcher";
import { type CommandCandidate, isWriteIntent } from "@/lib/commands/types";
import type { FoundTrades } from "@/lib/find-trades";
import { extractCommandIntent } from "@/server/commandIntentActions";

/** Below this, a local match is a guess, so offer the Gemini fallback. */
const LOCAL_CONFIDENCE_THRESHOLD = 0.9;
/** cmdk picks the first row by itself when no value is set. While a search runs, no row may be chosen. */
const NO_ROW = "no-row";
const RETRY_ROW = "retry";
const MOVE_KEYS = new Set(["ArrowDown", "ArrowUp", "Home", "End"]);
const VIM_MOVE_KEYS = new Set(["n", "p", "j", "k"]);

const isMoveKey = (event: KeyboardEvent) =>
	MOVE_KEYS.has(event.key) || (event.ctrlKey && VIM_MOVE_KEYS.has(event.key));

function firstRow(
	status: FindStatus,
	found: FoundTrades | undefined,
	commands: CommandCandidate[],
) {
	if (commands[0]?.isComplete) return commands[0].id;
	if (status === FindStatus.Searching) return NO_ROW;
	if (status === FindStatus.Failed) return RETRY_ROW;
	const trade = found?.trades[0];
	return trade ? tradeValue(trade.id) : (commands[0]?.id ?? NO_ROW);
}

/** The chosen row: the first one, until the trader moves. New text starts again at the first one. */
function useChosenRow(text: string, first: string) {
	const [moved, setMoved] = useState<{ text: string; value: string }>();
	const [isPadded, setIsPadded] = useState(false);
	const isMoving = useRef(false);
	const value = moved?.text === text ? moved.value : first;
	return {
		value,
		// cmdk trims the value, but reads it again only when it changes. The space makes it drop its own pick.
		cmdkValue: isPadded ? `${value} ` : value,
		/** cmdk also reports the row that it picks itself; only a key or the pointer moves the choice. */
		onValueChange: (next: string) => {
			if (isMoving.current) setMoved({ text, value: next });
			else setIsPadded((padded) => !padded);
		},
		startMove: () => {
			isMoving.current = true;
		},
		endMove: () => {
			isMoving.current = false;
		},
	};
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
	const [interpreting, setInterpreting] = useState(false);
	const [interpretError, setInterpretError] = useState<string>();
	const request = useRef(0);
	const find = useFindTrades(query);
	const commands = matchCommands(query);
	const lead = commands[0]?.isComplete ? commands[0] : undefined;
	const text = query.trim();
	const chosen = useChosenRow(
		text,
		firstRow(find.status, find.found, commands),
	);

	// A result for older text, or for a closed panel, must do nothing.
	useEffect(
		() => () => {
			request.current++;
		},
		[],
	);
	const changeQuery = (next: string) => {
		request.current++;
		chosen.endMove();
		setInterpreting(false);
		setInterpretError(undefined);
		onQueryChange(next);
	};
	const speech = useSpeechInput(changeQuery);
	const interpret = async () => {
		if (interpreting) return;
		const id = ++request.current;
		setInterpreting(true);
		setInterpretError(undefined);
		const outcome = await readIntent(text);
		if (id !== request.current) return;
		setInterpreting(false);
		if (typeof outcome === "string") setInterpretError(outcome);
		else onChoose(outcome);
	};
	/** Enter before the results are there opens the first result, but never a form that logs something. */
	const openFirst = async () => {
		const id = ++request.current;
		const results = await find.load().catch(() => undefined);
		if (id !== request.current || !results) return;
		const [trade] = results.trades;
		if (trade) onOpenTrade(trade.id);
		else if (commands[0] && !isWriteIntent(commands[0].intent))
			onChoose(commands[0]);
	};
	const handleKeyDown = (event: KeyboardEvent) => {
		if (isMoveKey(event)) {
			request.current++;
			chosen.startMove();
		}
		if (
			event.key === "Enter" &&
			!event.nativeEvent.isComposing &&
			chosen.value === NO_ROW &&
			find.status === FindStatus.Searching
		) {
			event.preventDefault();
			void openFirst();
		}
	};

	const isUnsure =
		text.length > 0 &&
		(commands[0]?.confidence ?? 0) < LOCAL_CONFIDENCE_THRESHOLD;
	const hasTrades = Boolean(find.found?.trades.length);
	const canInterpret =
		isUnsure &&
		(/\s/.test(text) || (find.status !== FindStatus.Searching && !hasTrades));
	const rest = lead ? commands.slice(1) : commands;
	const error = interpretError ?? speech.error;

	return (
		<Command
			shouldFilter={false}
			value={chosen.cmdkValue}
			onValueChange={chosen.onValueChange}
			onKeyDown={handleKeyDown}
			onPointerMoveCapture={chosen.startMove}
			className="flex min-h-0 flex-col"
		>
			<FindInput
				query={query}
				onQueryChange={(next) => {
					speech.clearError();
					changeQuery(next);
				}}
				speech={speech}
				isDisabled={interpreting}
			/>
			{speech.listening && <ListeningStatus interim={speech.interim} />}
			<Command.List className="max-h-[min(28rem,60dvh)] scroll-py-2 overflow-x-hidden overflow-y-auto pt-1.5 pb-2">
				{lead && (
					<CommandRow
						candidate={lead}
						disabled={interpreting}
						onSelect={() => onChoose(lead)}
					/>
				)}
				<TradeResults
					text={text}
					find={find}
					isQuiet={Boolean(lead)}
					isDisabled={interpreting}
					onOpenTrade={onOpenTrade}
					onShowSymbol={onShowSymbol}
				/>
				{find.status === FindStatus.Failed && (
					<FindRow value={RETRY_ROW} onSelect={find.retry}>
						Your trades could not be searched. Try again
					</FindRow>
				)}
				{(rest.length > 0 || canInterpret) && (
					<Command.Group heading="Pages and actions" className={GROUP_CLASS}>
						{rest.map((candidate) => (
							<CommandRow
								key={candidate.id}
								candidate={candidate}
								disabled={interpreting}
								onSelect={() => onChoose(candidate)}
							/>
						))}
						{canInterpret && (
							<InterpretRow
								isInterpreting={interpreting}
								onSelect={() => void interpret()}
							/>
						)}
					</Command.Group>
				)}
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

/** What Gemini understood, or the reason why it did not. */
async function readIntent(command: string): Promise<CommandCandidate | string> {
	try {
		return (
			toCommandCandidate(await extractCommandIntent({ data: { command } })) ??
			"Gemini found no page or action in that text. Try other words."
		);
	} catch (error) {
		return error instanceof Error
			? error.message
			: "Gemini could not read that text. Try other words.";
	}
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
