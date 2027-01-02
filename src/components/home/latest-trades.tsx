import { Link } from "@tanstack/react-router";
import { TradeRows } from "@/components/insights/trade-rows";
import { Skeleton } from "@/components/ui/skeleton";
import type { useHomeScope } from "@/hooks/use-home";
import { useScopeSearch } from "@/hooks/use-scope-search";
import { HomeQuery } from "./home-query";

export function LatestTrades({
	trades,
}: Pick<ReturnType<typeof useHomeScope>, "trades">) {
	const scope = useScopeSearch();
	return (
		<section
			aria-label="Latest trades"
			className="min-w-0 rounded-lg bg-card p-4"
		>
			<div className="mb-1 flex items-baseline justify-between gap-3">
				<h2 className="text-lg font-medium">Latest trades</h2>
				<Link
					to="/trades"
					search={scope}
					className="touch-area text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
				>
					See all
				</Link>
			</div>
			<HomeQuery
				query={trades}
				name="latest trades"
				loading={<Skeleton className="h-44 w-full" />}
			>
				{({ latest }) =>
					latest.length ? (
						<TradeRows
							label="Latest trades"
							trades={latest}
							search={{}}
							withNotes
							withBars
						/>
					) : (
						<p className="text-sm text-muted-foreground">
							No closed trades here.
						</p>
					)
				}
			</HomeQuery>
		</section>
	);
}
