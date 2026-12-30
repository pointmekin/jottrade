import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { HoverDetail } from "@/components/hover-detail";
import { Button } from "@/components/ui/button";
import { useCurrency } from "@/hooks/use-currency";
import { useOpenPositions } from "@/hooks/use-home";
import { useMoney } from "@/hooks/use-money";
import { useNow } from "@/hooks/use-now";
import { Broker } from "@/lib/broker";
import type { FormatMoney } from "@/lib/currency";
import { CLEARED_TRADE_FILTERS, toPeriodSearch } from "@/lib/journal-search";
import { describePriceAge } from "@/lib/open-position";
import { PeriodPreset } from "@/lib/period";
import { TradeStatus } from "@/lib/trade";
import type { OpenPosition } from "@/server/homeActions";
import { HomeQuery } from "./home-query";
import { OpenPositionRow } from "./open-position-row";

const FIRST_SIZE = 5;

/** Without the filters of Home, because Trades keeps each one that is not named here. */
const OPEN_GROUP = {
	...CLEARED_TRADE_FILTERS,
	...toPeriodSearch({ preset: PeriodPreset.All }),
	savedView: undefined,
	status: TradeStatus.Open,
};

function riskText(
	positions: OpenPosition[],
	currency: string,
	formatMoney: FormatMoney,
) {
	const known = positions.flatMap(({ risk }) => (risk === null ? [] : [risk]));
	const unknown = positions.length - known.length;
	const total = formatMoney(
		known.reduce((sum, risk) => sum + risk, 0),
		currency,
	);
	if (known.length === 0) return "Risk unknown";
	return unknown ? `${total} at risk, ${unknown} unknown` : `${total} at risk`;
}

/** How old the oldest price is, and what JotTrade calculated itself. */
function PriceNote({ positions }: { positions: OpenPosition[] }) {
	const now = useNow();
	const times = positions.flatMap(({ readAt }) =>
		readAt ? [Date.parse(readAt)] : [],
	);
	const age = times.length
		? describePriceAge(new Date(Math.min(...times)).toISOString(), now)
		: null;
	const hasExness = positions.some(
		(item) => item.broker === Broker.Exness && item.floatingResult !== null,
	);
	if (!age && !hasExness) return null;
	const text = age ? `Prices are ${age}` : "About these results";
	const className = "mt-1 text-xs text-muted-foreground";
	if (!hasExness) return <p className={className}>{text}</p>;
	return (
		<HoverDetail
			className={`${className} underline decoration-dotted underline-offset-4`}
			detail="JotTrade calculates Exness results from the last one-minute price, so they can differ from the Exness app. Swap and commission are not in them."
		>
			{text}
		</HoverDetail>
	);
}

function Positions({ positions }: { positions: OpenPosition[] }) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	const [isAll, setIsAll] = useState(false);
	const shown = isAll ? positions : positions.slice(0, FIRST_SIZE);
	const more = positions.length - shown.length;
	return (
		<>
			<div className="mb-1 flex items-baseline justify-between gap-3">
				<h2 className="text-xl font-medium">
					<Link
						to="/trades"
						search={OPEN_GROUP}
						aria-label={`Open, ${positions.length}. Show in Trades`}
						className="underline-offset-4 hover:underline"
					>
						Open{" "}
						<span className="font-normal text-muted-foreground">
							{positions.length}
						</span>
					</Link>
				</h2>
				<span className="text-xs text-muted-foreground">
					{riskText(positions, currency, formatMoney)}
				</span>
			</div>
			<ul aria-label="Open positions">
				{shown.map((position) => (
					<OpenPositionRow key={position.id} position={position} />
				))}
			</ul>
			{more > 0 && (
				<Button
					variant="link"
					className="px-0 text-muted-foreground pointer-coarse:px-0"
					onClick={() => setIsAll(true)}
				>
					{`${more} more`}
				</Button>
			)}
			<PriceNote positions={positions} />
		</>
	);
}

/** Every open trade of the account, whatever the period and the filters say. */
export function OpenPositions() {
	const query = useOpenPositions();
	if (query.isPending || query.data?.length === 0) return null;
	return (
		<section aria-label="Open" className="min-w-0 max-lg:order-first">
			<HomeQuery query={query} name="open trades">
				{(positions) => <Positions positions={positions} />}
			</HomeQuery>
		</section>
	);
}
