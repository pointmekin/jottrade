import { Plus, Target } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { useCurrency } from "@/hooks/use-currency";
import { useMoney } from "@/hooks/use-money";
import type { GroupSummary } from "@/lib/group-summary";
import { METRIC_TONE_CLASS, toneOf } from "@/lib/metric";
import type { Strategy } from "@/lib/playbook";
import { plural } from "@/lib/risk-rule-format";
import { cn } from "@/lib/utils";

interface StrategyListProps {
	strategies: Strategy[];
	/** The closed trades of each strategy in the scope, by strategy id. Undefined while they load. */
	results: Map<string, GroupSummary> | undefined;
	selectedId: number | null;
	onSelect: (s: Strategy) => void;
	onCreate: () => void;
}

function StrategyRow({
	strategy,
	result,
	isLoaded,
	isSelected,
	onSelect,
}: {
	strategy: Strategy;
	result: GroupSummary | undefined;
	isLoaded: boolean;
	isSelected: boolean;
	onSelect: (s: Strategy) => void;
}) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	return (
		<li>
			<button
				type="button"
				aria-current={isSelected || undefined}
				className={cn(
					"flex min-h-11 w-full min-w-0 items-center justify-between gap-3 rounded-md px-2 py-1 text-left text-sm transition-colors focus-visible:-outline-offset-2",
					isSelected ? "bg-secondary" : "hover:bg-hover",
				)}
				onClick={() => onSelect(strategy)}
			>
				<span className="min-w-0">
					<span className="block truncate">{strategy.name}</span>
					<span className="block min-h-4 text-xs text-muted-foreground">
						{isLoaded && plural(result?.count ?? 0, "trade")}
					</span>
				</span>
				{result && (
					<span
						className={cn(
							"shrink-0",
							METRIC_TONE_CLASS[toneOf(result.totalPnl)],
						)}
					>
						{formatMoney(result.totalPnl, currency, { signed: true })}
					</span>
				)}
			</button>
		</li>
	);
}

export function StrategyList({
	strategies,
	results,
	selectedId,
	onSelect,
	onCreate,
}: StrategyListProps) {
	if (!strategies.length) {
		return (
			<EmptyState
				icon={Target}
				title="No strategies yet"
				description="Name the setups you trade, then set one on each trade to see which ones pay."
				action={
					<Button onClick={onCreate}>
						<Plus className="size-4" /> Create a strategy
					</Button>
				}
			/>
		);
	}

	const active = strategies.filter((s) => !s.archivedAt);
	const archived = strategies.filter((s) => s.archivedAt);
	const items = (list: Strategy[]) => (
		<ul>
			{list.map((s) => (
				<StrategyRow
					key={s.id}
					strategy={s}
					result={results?.get(String(s.id))}
					isLoaded={results !== undefined}
					isSelected={selectedId === s.id}
					onSelect={onSelect}
				/>
			))}
		</ul>
	);

	return (
		<div className="space-y-1 lg:-mx-2">
			{items(active)}
			<Button variant="ghost" onClick={onCreate} className="px-2">
				<Plus aria-hidden strokeWidth={1.5} /> New strategy
			</Button>
			{archived.length > 0 && (
				<details open={archived.some((s) => s.id === selectedId) || undefined}>
					<summary className="cursor-pointer px-2 py-2 text-sm text-muted-foreground">
						Archived ({archived.length})
					</summary>
					{items(archived)}
				</details>
			)}
		</div>
	);
}
