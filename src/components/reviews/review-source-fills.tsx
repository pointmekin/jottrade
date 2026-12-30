import { useMoney } from "@/hooks/use-money";
import type { FormatMoney } from "@/lib/currency";
import { ExecutionKind, formatQuantity } from "@/lib/position";
import type { ReviewFillSnapshot } from "@/lib/review";

function fillLabel(
	fill: ReviewFillSnapshot,
	unit: string,
	currency: string,
	formatMoney: FormatMoney,
) {
	const quantity = `${formatQuantity(Number(fill.quantity))} ${unit}`;
	if (fill.kind === ExecutionKind.Entry)
		return `Entry ${quantity} at ${Number(fill.price)}`;
	const realized =
		fill.realizedPnl === null
			? "P&L not known"
			: formatMoney(Number(fill.realizedPnl), currency, { signed: true });
	if (fill.closesPosition)
		return `Final exit ${quantity} · ${realized} · position closed`;
	return `Partial exit ${quantity} · ${realized} · position still open`;
}

export function ReviewSourceFills({
	unit,
	fills,
	currency,
}: {
	unit: string;
	fills: ReviewFillSnapshot[];
	currency: string;
}) {
	const { formatMoney } = useMoney();
	return (
		<ul className="text-xs tabular-nums text-muted-foreground">
			{fills.map((fill) => (
				<li key={`${fill.executedAt}-${fill.kind}-${fill.quantity}`}>
					{fillLabel(fill, unit, currency, formatMoney)}
				</li>
			))}
		</ul>
	);
}
