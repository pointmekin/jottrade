import { Command } from "cmdk";
import {
	FindRow,
	SymbolRow,
	TradeRow,
} from "@/components/command-palette/find-rows";
import { Kbd } from "@/components/ui/kbd";
import { Spinner } from "@/components/ui/spinner";
import { FindStatus, type useFindTrades } from "@/hooks/use-find-trades";
import { type CommandCandidate, isWriteIntent } from "@/lib/commands/types";
import { RETRY_ROW, tradeRow } from "@/lib/find-trades";

const GROUP_CLASS =
	"[&_[cmdk-group-heading]]:px-4 [&_[cmdk-group-heading]]:py-1 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-faint";
const NOTICE_CLASS = "block px-4 py-2 text-sm text-muted-foreground";

export function TradeResults({
	text,
	find: { status, found, accountName },
	isQuiet,
	isDisabled,
	onOpenTrade,
	onShowSymbol,
}: {
	text: string;
	find: ReturnType<typeof useFindTrades>;
	/** The text is already a complete action, so a search with no result needs no words. */
	isQuiet: boolean;
	isDisabled: boolean;
	onOpenTrade: (tradeId: number) => void;
	onShowSymbol: (symbol: string) => void;
}) {
	if (status === FindStatus.Idle || status === FindStatus.Failed) return null;
	if (!found?.trades.length) {
		if (isQuiet) return null;
		return (
			<output className={NOTICE_CLASS}>
				{status === FindStatus.Searching
					? "Searching your trades…"
					: `No trade in ${accountName} matches “${text}”.`}
			</output>
		);
	}
	// Rows of the text before this one stay in place, but nobody can open them.
	const isOld = status === FindStatus.Searching;
	return (
		<Command.Group heading="Trades" className={GROUP_CLASS} aria-busy={isOld}>
			{found.trades.map((trade) => (
				<TradeRow
					key={trade.id}
					trade={trade}
					value={tradeRow(trade.id)}
					disabled={isDisabled || isOld}
					onSelect={() => onOpenTrade(trade.id)}
				/>
			))}
			{found.symbols.map((symbol) => (
				<SymbolRow
					key={symbol.symbol}
					found={symbol}
					value={`symbol:${symbol.symbol}`}
					disabled={isDisabled || isOld}
					onSelect={() => onShowSymbol(symbol.symbol)}
				/>
			))}
			{found.hasMore && !found.symbols.length && (
				<p className={NOTICE_CLASS}>
					More trades match. Add a word to narrow them down.
				</p>
			)}
		</Command.Group>
	);
}

export function CommandRow({
	candidate,
	disabled,
	onSelect,
}: {
	candidate: CommandCandidate;
	disabled: boolean;
	onSelect: () => void;
}) {
	return (
		<FindRow value={candidate.id} disabled={disabled} onSelect={onSelect}>
			<span className="min-w-0 flex-1 truncate">{candidate.title}</span>
			{candidate.shortcut && (
				<Kbd className="max-sm:hidden">{candidate.shortcut}</Kbd>
			)}
			{candidate.isComplete && isWriteIntent(candidate.intent) && (
				<span className="shrink-0 text-xs text-faint">
					Check it before saving
				</span>
			)}
		</FindRow>
	);
}

function InterpretRow({
	isInterpreting,
	onSelect,
}: {
	isInterpreting: boolean;
	onSelect: () => void;
}) {
	return (
		<FindRow value="interpret" onSelect={onSelect}>
			<span className="min-w-0">
				<span className="flex items-center gap-2">
					{isInterpreting && <Spinner className="size-3.5" />}
					{isInterpreting ? "Interpreting…" : "Interpret with Gemini"}
				</span>
				<span className="block text-xs text-muted-foreground">
					Sends this text to Google. Nothing is saved until you confirm it.
				</span>
			</span>
		</FindRow>
	);
}

export function RetryRow({ onSelect }: { onSelect: () => void }) {
	return (
		<FindRow value={RETRY_ROW} onSelect={onSelect}>
			Your trades could not be searched. Try again
		</FindRow>
	);
}

export function CommandResults({
	commands,
	canInterpret,
	isInterpreting,
	onChoose,
	onInterpret,
}: {
	commands: CommandCandidate[];
	canInterpret: boolean;
	isInterpreting: boolean;
	onChoose: (candidate: CommandCandidate) => void;
	onInterpret: () => void;
}) {
	if (!commands.length && !canInterpret) return null;
	return (
		<Command.Group heading="Pages and actions" className={GROUP_CLASS}>
			{commands.map((candidate) => (
				<CommandRow
					key={candidate.id}
					candidate={candidate}
					disabled={isInterpreting}
					onSelect={() => onChoose(candidate)}
				/>
			))}
			{canInterpret && (
				<InterpretRow isInterpreting={isInterpreting} onSelect={onInterpret} />
			)}
		</Command.Group>
	);
}
