import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { usePositionExecutions } from "@/hooks/use-position-executions";
import { invalidateTradeQueries } from "@/lib/query-keys";
import type { Trade } from "@/lib/trade";
import { ungroupPosition } from "@/server/positionActions";

interface GroupedPositionProps {
	trade: Trade;
	onUngrouped: () => void;
}

/** A broker row that is a part of a position says so at the top of its page. */
export function GroupedRowNotice({ trade }: { trade: Trade }) {
	if (!trade.groupedIntoId) return null;
	return (
		<p className="mb-4 text-sm text-muted-foreground">
			This broker row is part of a grouped position.{" "}
			<Link
				to="/trades/$tradeId"
				params={{ tradeId: String(trade.groupedIntoId) }}
				className="text-foreground underline"
			>
				View position
			</Link>
		</p>
	);
}

export function GroupedPosition({ trade, onUngrouped }: GroupedPositionProps) {
	const query = usePositionExecutions(trade.id, !trade.groupedIntoId);
	const legs = query.data?.legs ?? [];
	if (!legs.length) return null;
	return (
		<div className="flex flex-wrap items-center justify-between gap-2">
			<p className="text-sm">
				Grouped from {legs.length} broker rows:{" "}
				<span className="tabular-nums">
					{legs.map((leg) => `Ticket ${leg.brokerTicket ?? leg.id}`).join(", ")}
				</span>
			</p>
			<UngroupButton tradeId={trade.id} onUngrouped={onUngrouped} />
		</div>
	);
}

function UngroupButton({
	tradeId,
	onUngrouped,
}: {
	tradeId: number;
	onUngrouped: () => void;
}) {
	const queryClient = useQueryClient();
	const [isOpen, setIsOpen] = useState(false);
	const ungroup = useMutation({
		mutationFn: () => ungroupPosition({ data: { tradeId } }),
		onSuccess: () => {
			setIsOpen(false);
			void invalidateTradeQueries(queryClient);
			onUngrouped();
		},
	});
	return (
		<AlertDialog
			open={isOpen}
			onOpenChange={(next) => {
				if (ungroup.isPending) return;
				if (next) ungroup.reset();
				setIsOpen(next);
			}}
		>
			<AlertDialogTrigger asChild>
				<Button type="button" variant="outline">
					Ungroup
				</Button>
			</AlertDialogTrigger>
			<AlertDialogContent className="border-border bg-popover text-popover-foreground">
				<AlertDialogHeader>
					<AlertDialogTitle>Ungroup this position?</AlertDialogTitle>
					<AlertDialogDescription>
						The position and its notes are removed. The broker rows show again
						as separate trades with their own notes and tags.
					</AlertDialogDescription>
				</AlertDialogHeader>
				{ungroup.error && (
					<p role="alert" className="text-sm text-warning">
						{ungroup.error.message}
					</p>
				)}
				<AlertDialogFooter>
					<AlertDialogCancel disabled={ungroup.isPending}>
						Cancel
					</AlertDialogCancel>
					<AlertDialogAction
						variant="destructive"
						disabled={ungroup.isPending}
						onClick={(event) => {
							event.preventDefault();
							ungroup.mutate();
						}}
					>
						{ungroup.isPending ? "Ungrouping…" : "Ungroup"}
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}
