import { Link } from "@tanstack/react-router";
import { useDayClock } from "@/hooks/use-day-clock";
import { formatInstrumentPrice } from "@/lib/instrument-price";
import { type AddCheck, AddGap, AddOutcome } from "@/lib/losing-add";
import { type Trade, TradeSide } from "@/lib/trade";
import { axisTimeText } from "@/lib/trade-time";

const GAP_TEXT: Record<AddGap, string> = {
	[AddGap.OwnPrice]: "this trade has no entry price",
	[AddGap.OwnEntries]:
		"the journal has only the average price of this position",
	[AddGap.EarlierFact]:
		"an entry that was still open has no known price or size",
	[AddGap.EarlierExitTime]: "an earlier trade has no known close time",
};

/** The earlier entry and the new one, without a judgement: some traders plan their entries in steps. */
export function LosingAdd({
	trade,
	check,
}: {
	trade: Trade;
	check: AddCheck | null;
}) {
	const { timeZone } = useDayClock(trade.portfolioId);
	if (!check || check.outcome === AddOutcome.NotAdded) return null;
	if (check.outcome === AddOutcome.Unknown)
		return (
			<p className="text-sm text-muted-foreground">
				{`Added to a losing trade: not known, because ${GAP_TEXT[check.gap]}.`}
			</p>
		);
	const { entry, earlier, average } = check;
	const price = (value: number) => formatInstrumentPrice(value, trade.symbol);
	const entryText = ({ at, price: value }: typeof entry) =>
		`${price(value)} on ${axisTimeText(new Date(at), false, timeZone)}`;
	const side = trade.side === TradeSide.Long ? "below" : "above";
	const averageText =
		price(average) === price(earlier.price)
			? ""
			: `, ${side} your average of ${price(average)}`;
	return (
		<p className="text-sm">
			{"Added to a losing trade: you entered at "}
			{earlier.tradeId === trade.id ? (
				entryText(earlier)
			) : (
				<Link
					to="/trades/$tradeId"
					params={{ tradeId: String(earlier.tradeId) }}
					className="underline underline-offset-4"
				>
					{entryText(earlier)}
				</Link>
			)}
			{`, then at ${entryText(entry)}${averageText}.`}
		</p>
	);
}
