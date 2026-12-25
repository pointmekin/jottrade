import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { InsightQuery } from "@/components/insights/insight-query";
import { StrategyList } from "@/components/strategies/StrategyList";
import {
	StrategyEditor,
	StrategyView,
} from "@/components/strategies/strategy-panel";
import { usePerformanceInsights } from "@/hooks/use-insights";
import { pageTitle } from "@/lib/page-title";
import type { Strategy } from "@/lib/playbook";
import { QueryKey } from "@/lib/query-keys";
import { getStrategies } from "@/server/strategyActions";

export const Route = createFileRoute("/_authenticated/insights/strategies")({
	validateSearch: z.object({
		strategy: z.number().int().positive().optional().catch(undefined),
	}),
	head: pageTitle("Strategies"),
	component: StrategiesPage,
});

function StrategiesPage() {
	const strategies = useQuery({
		queryKey: [QueryKey.Strategies],
		queryFn: () => getStrategies({ data: undefined }),
	});
	return (
		<InsightQuery query={strategies} name="strategies">
			{(list) => <Strategies strategies={list} />}
		</InsightQuery>
	);
}

function Strategies({ strategies }: { strategies: Strategy[] }) {
	const { strategy: strategyId } = Route.useSearch();
	const navigate = useNavigate();
	// The strategy in the form, null for a new one. The list refetches while a save
	// or a delete finishes, and the form must keep its strategy until then.
	const [editing, setEditing] = useState<Strategy | null>();
	const isNew = editing === null;
	const performance = usePerformanceInsights();
	const results =
		performance.data &&
		new Map(performance.data.byStrategy.map((group) => [group.key, group]));

	const selected =
		strategies.find(({ id }) => id === strategyId) ??
		strategies.find(({ archivedAt }) => !archivedAt) ??
		strategies.at(0);
	const show = (id: number | undefined) => {
		setEditing(undefined);
		return navigate({
			to: ".",
			search: (prev) => ({ ...prev, strategy: id }),
			resetScroll: false,
		});
	};

	if (strategies.length === 0 && !isNew)
		return (
			<StrategyList
				strategies={strategies}
				results={results}
				selectedId={null}
				onSelect={() => {}}
				onCreate={() => setEditing(null)}
			/>
		);
	return (
		<div className="grid gap-x-10 gap-y-8 lg:grid-cols-[14rem_minmax(0,1fr)]">
			{strategies.length > 0 && (
				<StrategyList
					strategies={strategies}
					results={results}
					selectedId={isNew ? null : ((editing ?? selected)?.id ?? null)}
					onSelect={({ id }) => show(id)}
					onCreate={() => setEditing(null)}
				/>
			)}
			{editing === undefined && selected && (
				<StrategyView
					key={selected.id}
					strategy={selected}
					onEdit={() => setEditing(selected)}
				/>
			)}
			{editing !== undefined && (
				<StrategyEditor
					key={editing?.id ?? "new"}
					strategy={editing}
					onSaved={({ id, name }) => {
						toast.success(`${name} is saved.`);
						show(id);
					}}
					onChanged={({ id }) => show(id)}
					onDeleted={() => show(undefined)}
					onClose={() => setEditing(undefined)}
				/>
			)}
		</div>
	);
}
