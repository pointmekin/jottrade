import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId } from "react";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { NO_STRATEGY } from "@/lib/journal-search";
import { strategyLabel } from "@/lib/playbook";
import { invalidateTradeQueries, QueryKey } from "@/lib/query-keys";
import type { Trade } from "@/lib/trade";
import { getStrategies } from "@/server/strategyActions";
import { updateTrade } from "@/server/tradeActions";

/** The strategy of the trade. A choice saves at once. */
export function TradeStrategy({ trade }: { trade: Trade }) {
	const id = useId();
	const queryClient = useQueryClient();
	const { data: strategies = [] } = useQuery({
		queryKey: [QueryKey.Strategies],
		queryFn: () => getStrategies(),
	});
	const save = useMutation({
		mutationFn: (value: string) =>
			updateTrade({
				data: {
					id: trade.id,
					expectedRevision: trade.editRevision,
					setupId: value === NO_STRATEGY ? null : Number(value),
				},
			}),
		onSuccess: () => invalidateTradeQueries(queryClient),
	});
	const saved = trade.setupId?.toString() ?? NO_STRATEGY;
	const options = strategies.filter(
		(item) => !item.archivedAt || item.id === trade.setupId,
	);
	return (
		<div className="space-y-1.5">
			<label htmlFor={id} className="block text-sm font-medium">
				Strategy of this trade
			</label>
			<Select
				value={save.isPending ? save.variables : saved}
				disabled={save.isPending}
				onValueChange={(value) => save.mutate(value)}
			>
				<SelectTrigger id={id} className="w-full border-input bg-field">
					<SelectValue placeholder="Loading" />
				</SelectTrigger>
				<SelectContent>
					<SelectItem value={NO_STRATEGY}>No strategy</SelectItem>
					{options.map((item) => (
						<SelectItem key={item.id} value={String(item.id)}>
							{strategyLabel(item)}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
			{save.error && (
				<p role="alert" className="text-sm text-warning">
					The strategy was not saved. {save.error.message}
				</p>
			)}
		</div>
	);
}
