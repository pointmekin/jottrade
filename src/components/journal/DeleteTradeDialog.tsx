import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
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
import { useDayClock } from "@/hooks/use-day-clock";
import { wallClock } from "@/lib/date";
import { invalidateTradeQueries } from "@/lib/query-keys";
import type { Trade } from "@/lib/trade";
import { deleteTrade } from "@/server/tradeActions";

interface DeleteTradeDialogProps {
	trade: Pick<Trade, "id" | "symbol" | "side" | "entryDate">;
	onDeleted: () => void;
}

export function DeleteTradeDialog({
	trade,
	onDeleted,
}: DeleteTradeDialogProps) {
	const queryClient = useQueryClient();
	const { timeZone } = useDayClock();
	const { month, day, year, time } = wallClock(
		new Date(trade.entryDate),
		timeZone,
	);
	const [open, setOpen] = useState(false);
	const deleteMutation = useMutation({
		mutationFn: () => deleteTrade({ data: { id: trade.id } }),
		onSuccess: () => {
			invalidateTradeQueries(queryClient);
			setOpen(false);
			onDeleted();
		},
	});

	const handleOpenChange = (nextOpen: boolean) => {
		if (deleteMutation.isPending) return;
		if (nextOpen) deleteMutation.reset();
		setOpen(nextOpen);
	};

	const errorMessage =
		deleteMutation.error instanceof Error
			? deleteMutation.error.message
			: "The trade could not be deleted. Please try again.";

	return (
		<AlertDialog open={open} onOpenChange={handleOpenChange}>
			<AlertDialogTrigger asChild>
				<Button variant="ghost" type="button">
					<Trash2 className="h-4 w-4" />
					Delete trade
				</Button>
			</AlertDialogTrigger>
			<AlertDialogContent className="border-border bg-popover text-popover-foreground">
				<AlertDialogHeader>
					<AlertDialogTitle>Delete trade?</AlertDialogTitle>
					<AlertDialogDescription>
						This will permanently delete the {trade.symbol} {trade.side} trade
						from {`${month} ${day}, ${year} at ${time}`}. This cannot be undone.
					</AlertDialogDescription>
				</AlertDialogHeader>
				{deleteMutation.isError && (
					<p role="alert" className="text-sm text-warning">
						{errorMessage}
					</p>
				)}
				<AlertDialogFooter>
					<AlertDialogCancel disabled={deleteMutation.isPending}>
						Cancel
					</AlertDialogCancel>
					<AlertDialogAction
						variant="destructive"
						disabled={deleteMutation.isPending}
						onClick={(event) => {
							event.preventDefault();
							deleteMutation.mutate();
						}}
					>
						{deleteMutation.isPending ? "Deleting…" : "Delete permanently"}
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}
