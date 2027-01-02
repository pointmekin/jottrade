import { Link } from "@tanstack/react-router";
import { useId, useState } from "react";
import { SyncNow } from "@/components/broker/sync-now";
import { Badge } from "@/components/ui/badge";
import { useCurrency } from "@/hooks/use-currency";
import { useMoney } from "@/hooks/use-money";
import { useNow } from "@/hooks/use-now";
import { useTradeAccount } from "@/hooks/use-trade-account";
import { averageRText } from "@/lib/insight-text";
import { formatInstrumentPrice } from "@/lib/instrument-price";
import { METRIC_TONE_CLASS, toneOf } from "@/lib/metric";
import { describePriceAge } from "@/lib/open-position";
import { PeriodPreset } from "@/lib/period";
import { formatQuantity } from "@/lib/position";
import { type PositionTrack, positionTrack } from "@/lib/position-track";
import { describeGap } from "@/lib/price-gap-text";
import { TRADE_SIDE_LABEL, TradeStatus } from "@/lib/trade";
import { knownPrices } from "@/lib/trade-story";
import { cn } from "@/lib/utils";
import type { OpenPosition } from "@/server/homeActions";

const percent = (share: number) => `${(share * 100).toFixed(2)}%`;

/** From the stop at the left to the target at the right. The tick is the entry, the dot is the price now. */
function Track({ track }: { track: PositionTrack }) {
	const { entry, now, stop, target } = track;
	const from = stop ?? Math.min(entry, now ?? entry);
	const to = target ?? Math.max(entry, now ?? entry);
	return (
		<span aria-hidden className="relative mt-1.5 mb-0.5 block h-2.5">
			<span
				className="absolute top-1 h-0.5 rounded-full bg-pressed"
				style={{ left: percent(from), width: percent(Math.max(0, to - from)) }}
			/>
			{now !== null && (
				<span
					className={cn(
						"absolute top-1 h-0.5",
						now >= entry ? "bg-success" : "bg-destructive",
					)}
					style={{
						left: percent(Math.min(entry, now)),
						width: percent(Math.abs(now - entry)),
					}}
				/>
			)}
			<span
				className="absolute top-0.5 -ml-px h-1.5 w-px bg-muted-foreground"
				style={{ left: percent(entry) }}
			/>
			{now !== null && (
				<span
					className="-ml-1 absolute top-px size-2 rounded-full bg-foreground"
					style={{ left: percent(now) }}
				/>
			)}
		</span>
	);
}

function PriceAge({ position }: { position: OpenPosition }) {
	const now = useNow();
	const currency = useCurrency();
	const { price, readAt, connectionId } = position;
	const age = readAt && describePriceAge(readAt, now);
	const gap = describeGap(position, position.symbol, currency);
	return (
		<p className="flex flex-wrap items-center gap-x-2">
			{price !== null && age && <span>{`This price is ${age}.`}</span>}
			{gap && <span>{gap}</span>}
			{connectionId !== null && <SyncNow connectionId={connectionId} />}
		</p>
	);
}

function PositionDetail({
	position,
	track,
}: {
	position: OpenPosition;
	track: PositionTrack | null;
}) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	const { symbol, price, risk, quantity, unit } = position;
	const { entry, stop, movedStop, target } = knownPrices(position);
	const stopText = (movedStop ?? stop)?.text;
	return (
		<div className="space-y-1 pb-2 text-xs text-muted-foreground tabular-nums">
			<p className="flex justify-between gap-2">
				<span>{stopText ? `Stop ${stopText}` : "No stop"}</span>
				{price !== null && <span>{`Now ${price}`}</span>}
				<span>{target ? `Target ${target.text}` : "No target"}</span>
			</p>
			<p className="flex justify-between gap-2">
				<span>
					{`${formatQuantity(quantity)} ${unit} at ${formatInstrumentPrice(entry?.text, symbol)}`}
				</span>
				{track?.r != null && <span>{averageRText(track.r)}</span>}
			</p>
			{risk !== null && <p>{`${formatMoney(risk, currency)} at risk`}</p>}
			<PriceAge position={position} />
			<Link
				to="/trades/$tradeId"
				params={{ tradeId: String(position.id) }}
				search={{ status: TradeStatus.Open, period: PeriodPreset.All }}
				className="inline-flex min-h-6 items-center text-foreground underline-offset-4 hover:underline pointer-coarse:min-h-11"
			>
				Open trade
			</Link>
		</div>
	);
}

/** Name, result, and where the price is between the stop and the target. */
export function OpenPositionRow({ position }: { position: OpenPosition }) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	const detailId = useId();
	const [isOpen, setIsOpen] = useState(false);
	const account = useTradeAccount()?.(position);
	const { symbol, side, floatingResult } = position;
	const track = positionTrack(position, position.price);
	const { stop, movedStop } = knownPrices(position);
	const hasStop = Boolean(movedStop ?? stop);
	const result = floatingResult === null ? null : Number(floatingResult);
	return (
		<li>
			<button
				type="button"
				aria-expanded={isOpen}
				aria-controls={isOpen ? detailId : undefined}
				onClick={() => setIsOpen(!isOpen)}
				className="-mx-2 block w-[calc(100%+1rem)] pointer-coarse:min-h-11 rounded-md px-2 pt-[7px] pb-2 text-left text-sm hover:bg-hover"
			>
				<span className="flex justify-between gap-3">
					<span className="min-w-0 truncate">
						{symbol}{" "}
						<span className="text-muted-foreground">
							{TRADE_SIDE_LABEL[side]}
						</span>
						{!hasStop && <Badge variant="warning">No stop</Badge>}
					</span>
					{result === null ? (
						<Badge variant="secondary">
							{position.price === null ? "No price" : "No result"}
						</Badge>
					) : (
						<span
							className={cn(
								"shrink-0 tabular-nums",
								METRIC_TONE_CLASS[toneOf(result)],
							)}
						>
							{formatMoney(result, currency, { signed: true })}
						</span>
					)}
				</span>
				{account && (
					<span className="block truncate text-xs text-muted-foreground">
						{account}
					</span>
				)}
				{track && track.now !== null && <Track track={track} />}
			</button>
			{isOpen && (
				<div id={detailId}>
					<PositionDetail position={position} track={track} />
				</div>
			)}
		</li>
	);
}
