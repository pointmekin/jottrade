import { MetricCard } from "@/components/metric-card";
import { useBreakevenNote } from "@/hooks/use-breakeven-note";
import { neededWinRateText } from "@/lib/insight-text";
import { UNAVAILABLE } from "@/lib/metric";

/** The win rate, and the one that the average win and loss need. */
export function WinRateCard({
	winRate,
	neededWinRate,
	decidedTrades,
	sub,
	definition,
}: {
	winRate: number | null;
	neededWinRate: number | null;
	/** Wins and losses, without the breakeven trades. */
	decidedTrades: number;
	sub?: string;
	definition: string;
}) {
	const needed = neededWinRateText(neededWinRate, decidedTrades);
	return (
		<MetricCard
			label="Win rate"
			value={winRate === null ? UNAVAILABLE : `${winRate.toFixed(1)}%`}
			sub={
				(sub || needed) && (
					<>
						{sub}
						{needed && <span className="block">{needed}</span>}
					</>
				)
			}
			definition={<p>{definition}</p>}
		/>
	);
}

/** Under the figures, only while an account in view has a breakeven range. */
export function BreakevenNote() {
	const note = useBreakevenNote();
	return note && <p className="text-xs text-muted-foreground">{note}</p>;
}
