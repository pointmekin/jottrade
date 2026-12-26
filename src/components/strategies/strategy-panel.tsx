import { TraderNote } from "@/components/trader-note";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Strategy } from "@/lib/playbook";
import { StrategyForm } from "./StrategyForm";
import { StrategyPerformance } from "./StrategyPerformance";
import { StrategyStatusActions } from "./strategy-status-actions";

export function StrategyEditor({
	strategy,
	onSaved,
	onChanged,
	onDeleted,
	onClose,
}: {
	/** Null for a new strategy. */
	strategy: Strategy | null;
	onSaved: (strategy: Strategy) => void;
	onChanged: (strategy: Strategy) => void;
	onDeleted: () => void;
	onClose: () => void;
}) {
	return (
		<section
			aria-label={strategy ? "Edit strategy" : "New strategy"}
			className="max-w-2xl"
		>
			<div className="mb-6 flex flex-wrap items-center justify-between gap-3">
				<h2 className="flex items-center gap-2 text-base font-medium">
					{strategy ? "Edit strategy" : "New strategy"}
					{strategy?.archivedAt && <Badge variant="secondary">Archived</Badge>}
				</h2>
				<div className="flex flex-wrap gap-2">
					{strategy && (
						<StrategyStatusActions
							strategy={strategy}
							onChanged={onChanged}
							onDeleted={onDeleted}
						/>
					)}
					<Button type="button" variant="ghost" size="sm" onClick={onClose}>
						Cancel
					</Button>
				</div>
			</div>
			<StrategyForm strategy={strategy} onSaved={onSaved} />
		</section>
	);
}

export function StrategyView({
	strategy,
	onEdit,
}: {
	strategy: Strategy;
	onEdit: () => void;
}) {
	return (
		<section aria-label={strategy.name} className="min-w-0 space-y-6">
			<div className="flex items-start justify-between gap-3">
				<div className="min-w-0">
					<h2 className="flex flex-wrap items-center gap-2 text-base font-medium">
						{strategy.name}
						{strategy.archivedAt && <Badge variant="secondary">Archived</Badge>}
					</h2>
					{strategy.description && (
						<TraderNote label="Description" className="mt-3">
							{strategy.description}
						</TraderNote>
					)}
					{strategy.riskGuidance && (
						<TraderNote label="Risk guidance" className="mt-2">
							{strategy.riskGuidance}
						</TraderNote>
					)}
				</div>
				<Button variant="outline" onClick={onEdit}>
					Edit
				</Button>
			</div>
			<StrategyPerformance strategyId={strategy.id} />
		</section>
	);
}
