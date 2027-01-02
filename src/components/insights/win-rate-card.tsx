import { SplitBar } from "@/components/home/split-bar";
import { MetricCard } from "@/components/metric-card";
import { useBreakevenNote } from "@/hooks/use-breakeven-note";
import { neededWinRateText } from "@/lib/insight-text";
import { UNAVAILABLE } from "@/lib/metric";

/** The win rate, and the one that the average win and loss need. */
export function WinRateCard({
	winRate,
	neededWinRate,
	wins,
	losses,
	breakeven,
	sub,
	definition,
}: {
	winRate: number | null;
	neededWinRate: number | null;
	wins: number;
	losses: number;
	breakeven: number;
	sub?: string;
	definition: string;
}) {
	const needed = neededWinRateText(neededWinRate, wins + losses);
	return (
		<MetricCard
			label="Win rate"
			bar={
				wins + losses > 0 && (
					<SplitBar won={wins} even={breakeven} lost={losses} />
				)
			}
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
