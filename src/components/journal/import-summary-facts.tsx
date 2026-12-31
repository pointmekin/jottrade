import { Link } from "@tanstack/react-router";
import { useMoney } from "@/hooks/use-money";
import {
	type BatchFormat,
	FilePlatform,
	hasCosts,
	ResultBasis,
	zoneName,
} from "@/lib/csv-format";
import { fallbackSymbols, leftOutText } from "@/lib/csv-review";
import {
	ImportKind,
	type ImportReceipt,
	type ImportSummary,
} from "@/lib/import-batch";
import { levelsOf } from "@/lib/import-levels";

export function ImportSummaryFacts({
	batch,
	summary,
}: {
	batch: ImportReceipt;
	summary: ImportSummary;
}) {
	const { formatMoneyWithCode, exactMoney } = useMoney();
	const hasLevels =
		batch.kind === ImportKind.Trades && batch.rows.some((row) => levelsOf(row));
	return (
		<>
			<div className="rounded-lg bg-field p-3 text-sm">
				<p>
					{summary.rows} source records ·{" "}
					{Object.entries(summary.counts)
						.map(([action, count]) => `${count} ${action}`)
						.join(" · ")}
				</p>
				<p className="mt-1">
					Source realized net:{" "}
					{formatMoneyWithCode(Number(summary.sourceNet), batch.sourceCurrency)}{" "}
					· Account change:{" "}
					{formatMoneyWithCode(
						Number(summary.accountDelta),
						batch.sourceCurrency,
					)}
				</p>
				<p className="text-xs text-muted-foreground">
					Gross {exactMoney(summary.gross)} · signed commission{" "}
					{exactMoney(summary.commission)} · signed swap{" "}
					{exactMoney(summary.swap)}
				</p>
				{summary.unknownAmounts > 0 && (
					<p className="mt-1 text-warning">
						{summary.unknownAmounts} unreadable amounts. Source total is
						incomplete.
					</p>
				)}
				{summary.excluded > 0 && (
					<p className="mt-1 text-warning">
						{summary.excluded} records excluded. This is a partial import.
					</p>
				)}
			</div>
			{hasLevels && (
				<p className="text-xs text-muted-foreground">
					Trades without a stop or a target get the prices in this file, also
					the trades that are already recorded. An undo keeps these prices.
				</p>
			)}
			{summary.openRows > 0 && (
				<p className="text-xs text-muted-foreground">
					{summary.openRows} open records · reported net{" "}
					{exactMoney(summary.openNet)}. Open results are excluded from realized
					account changes.
				</p>
			)}
			{summary.warnings.map((warning) => (
				<p key={warning} className="text-xs text-warning">
					{warning}
				</p>
			))}
		</>
	);
}

const FILE_NAME: Record<FilePlatform, string> = {
	[FilePlatform.MetaTrader5]: "a MetaTrader 5 report",
	[FilePlatform.InteractiveBrokers]: "a Flex Query of Interactive Brokers",
};

function platformTotal(
	platform: FilePlatform,
	{ inFile, ofRows }: { inFile: string; ofRows: string },
	isEqual: boolean,
	hasOpen: boolean,
) {
	const isFills = platform === FilePlatform.InteractiveBrokers;
	if (isEqual) {
		const open = hasOpen
			? " This includes what the open positions cost until now."
			: "";
		return isFills
			? `The trades add up to the realized P/L in the file, ${inFile} after fees.`
			: `The positions add up to the deals in the report, ${inFile} after fees.${open}`;
	}
	return isFills
		? `The realized P/L in the file is ${inFile} after fees, and the trades below have ${ofRows} of it. The rest belongs to the rows that need an answer.`
		: `The deals in the report add up to ${inFile} after fees, and its positions to ${ofRows}. This occurs when the period starts or ends during a trade, or when the broker corrected a deal. Choose a longer period, or compare the two in MetaTrader 5.`;
}

/** The total that the file gives, next to the total of its rows. */
function FileTotal({
	format,
	batch,
}: {
	format: BatchFormat;
	batch: ImportReceipt;
}) {
	const { formatMoney } = useMoney();
	const { total } = format;
	if (!total) return null;
	const [inFile, ofRows] = [total.inFile, total.ofRows].map((value) =>
		formatMoney(Number(value), batch.sourceCurrency, { signed: true }),
	);
	const isEqual = Number(total.inFile) === Number(total.ofRows);
	if (format.platform)
		return (
			<p className={isEqual ? undefined : "text-warning"}>
				{platformTotal(
					format.platform,
					{ inFile, ofRows },
					isEqual,
					batch.summary.openRows > 0,
				)}
			</p>
		);
	const isGross =
		hasCosts(format) && format.resultBasis === ResultBasis.BeforeFees;
	if (isEqual)
		return (
			<p>{`The rows add up to the total in the file, ${inFile}${isGross ? " before fees" : ""}.`}</p>
		);
	return (
		<p className="text-warning">
			{`The file says a total of ${inFile}, and its rows add up to ${ofRows}. Check the columns.`}
		</p>
	);
}

/** What the trader must know about a file that JotTrade read with matched columns. */
export function FileFactsNote({
	format,
	batch,
}: {
	format: BatchFormat;
	batch: ImportReceipt;
}) {
	const leftOut = leftOutText(batch.rows);
	const symbols = fallbackSymbols(batch.rows);
	return (
		<div className="space-y-1 text-sm">
			{format.platform && (
				<p>{`JotTrade read this file as ${FILE_NAME[format.platform]}.`}</p>
			)}
			{format.timeZone && (
				<p className="text-muted-foreground">
					{`Times in the file are in ${zoneName(format.timeZone)}.`}
				</p>
			)}
			{leftOut && <p>{leftOut}</p>}
			<FileTotal format={format} batch={batch} />
			{symbols.length > 0 && (
				<p>
					{`JotTrade does not know the contract of ${symbols.join(", ")}, so it calculates 1 ${batch.sourceCurrency} for each point. If that is wrong, `}
					<Link to="/settings/symbols" className="underline underline-offset-4">
						save the symbol
					</Link>
					{" first, then check the file again."}
				</p>
			)}
		</div>
	);
}
