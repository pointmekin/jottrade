import { useMoney } from "@/hooks/use-money";
import {
	type PropEntryRecord,
	propTotals,
	returnText,
	type PropTotals as Totals,
} from "@/lib/prop-entry";

function Figure({ label, value }: { label: string; value: string }) {
	return (
		<div>
			<dt className="text-xs text-muted-foreground">{label}</dt>
			<dd className="text-sm tabular-nums">{value}</dd>
		</div>
	);
}

function CurrencyTotals({ totals }: { totals: Totals }) {
	const { formatMoneyWithCode } = useMoney();
	const { currency, paid, received, net, returnOnPaid } = totals;
	return (
		<dl
			aria-label={`Totals in ${currency}`}
			className="grid grid-cols-2 gap-x-8 gap-y-2 @lg:grid-cols-4"
		>
			<Figure label="Paid" value={formatMoneyWithCode(paid, currency)} />
			<Figure
				label="Received"
				value={formatMoneyWithCode(received, currency)}
			/>
			<Figure
				label="Net"
				value={formatMoneyWithCode(net, currency, { signed: true })}
			/>
			<Figure label="Return on paid" value={returnText(returnOnPaid)} />
		</dl>
	);
}

/** One row for each currency. */
export function PropTotals({ entries }: { entries: PropEntryRecord[] }) {
	return (
		<div className="@container space-y-4">
			{propTotals(entries).map((totals) => (
				<CurrencyTotals key={totals.currency} totals={totals} />
			))}
		</div>
	);
}
