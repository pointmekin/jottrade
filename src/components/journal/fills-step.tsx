import { useAccounts } from "@/hooks/use-accounts";
import type { DraftView, FileDraft } from "@/lib/csv-draft";
import type { CsvFormat } from "@/lib/csv-format";
import type { IbkrReport } from "@/lib/ibkr-file";
import { plural } from "@/lib/risk-rule-format";
import { AccountAnswer, ClockAnswers } from "./csv-answers";
import { type KnownFileProps, KnownFileStep } from "./known-file-step";

function FillFacts({
	draft,
	fills,
	leftOut,
}: {
	draft: FileDraft;
	fills: IbkrReport;
	leftOut: DraftView["leftOut"];
}) {
	const { accounts } = useAccounts();
	const account = accounts.find(({ id }) => id === draft.portfolioId)?.name;
	return (
		<>
			<p>
				{`${draft.fileName} is a Flex Query of Interactive Brokers. It has ${plural(fills.fillCount, "fill")} in ${plural(fills.symbolCount, "symbol")}, and they go to ${account}. JotTrade puts the fills together into trades.`}
			</p>
			{leftOut && <p className="text-muted-foreground">{leftOut}</p>}
		</>
	);
}

/** JotTrade knows the columns of a Flex Query. The file does not say its time zone. */
export function FillsStep({
	fills,
	...props
}: KnownFileProps & { fills: IbkrReport }) {
	const { draft, onChange } = props;
	const { symbol, at } = fills.first;
	const change = (patch: Partial<CsvFormat>) =>
		onChange({ ...draft, format: { ...draft.format, ...patch } });
	return (
		<KnownFileStep
			{...props}
			title="Interactive Brokers Flex Query"
			facts={({ leftOut }) => (
				<FillFacts draft={draft} fills={fills} leftOut={leftOut} />
			)}
			questions={({ facts, format }) => (
				<>
					<ClockAnswers format={format} facts={facts} onChange={change} />
					<AccountAnswer format={format} facts={facts} onChange={change} />
					<div className="space-y-1 text-xs text-muted-foreground">
						<p>
							{`Interactive Brokers writes New York time for most accounts, and local time for some accounts in Australia and Japan. The first fill in the file is ${symbol} at ${at}. Compare it with your platform.`}
						</p>
						<p>
							Is a position open in your journal from an earlier file? Then
							start this file where that one ended, or before.
						</p>
					</div>
				</>
			)}
		/>
	);
}
