import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { useRef } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useRestoreTrade } from "@/hooks/use-deleted-trades";
import { invalidateTradeQueries } from "@/lib/query-keys";
import type { Trade } from "@/lib/trade";
import { TRADE_BIN_DAYS, tradeName } from "@/lib/trade-bin";
import { deleteTrade } from "@/server/tradeActions";

const UNDO_MS = 20_000;

const focusUndo = (button: HTMLButtonElement | null) => button?.focus();

/** Deletes with one press. The message that follows has "Undo", and Settings has the trade for 30 days. */
export function DeleteTradeButton({
	trade,
	onDeleted,
}: {
	trade: Pick<Trade, "id" | "symbol" | "side">;
	onDeleted: () => void;
}) {
	const queryClient = useQueryClient();
	const restore = useRestoreTrade();
	const isByKeyboard = useRef(false);

	const showUndo = () => {
		const id = `deleted-trade-${trade.id}`;
		toast(`${tradeName(trade)} deleted`, {
			id,
			description: `It stays in Settings, Your data, for ${TRADE_BIN_DAYS} days.`,
			// A message that holds the keyboard focus must not go away by itself.
			duration: isByKeyboard.current ? Number.POSITIVE_INFINITY : UNDO_MS,
			action: (
				<Button
					ref={isByKeyboard.current ? focusUndo : undefined}
					variant="outline"
					type="button"
					onClick={() => {
						toast.dismiss(id);
						restore.mutate(trade);
					}}
				>
					Undo
				</Button>
			),
		});
	};

	const remove = useMutation({
		mutationFn: () => deleteTrade({ data: { id: trade.id } }),
		onSuccess: () => {
			void invalidateTradeQueries(queryClient);
			showUndo();
			onDeleted();
		},
	});

	return (
		<>
			<Button
				variant="destructive-outline"
				type="button"
				disabled={remove.isPending}
				onClick={(event) => {
					// A press of Enter or Space is a click without a pointer.
					isByKeyboard.current = event.detail === 0;
					remove.mutate();
				}}
			>
				<Trash2 aria-hidden />
				{remove.isPending ? "Deleting…" : "Delete trade"}
			</Button>
			{remove.error && (
				<p role="alert" className="basis-full text-sm text-warning">
					{remove.error.message}
				</p>
			)}
		</>
	);
}
