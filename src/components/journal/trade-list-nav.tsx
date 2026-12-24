import { useNavigate } from "@tanstack/react-router";
import { ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { useTradeNeighbours } from "@/hooks/use-trade-neighbours";

/** The place of the trade in the list it was opened from, and the arrows to the trades around it. */
export function TradeListNav({
	neighbours: { data, isError, refetch },
}: {
	neighbours: ReturnType<typeof useTradeNeighbours>;
}) {
	const navigate = useNavigate({ from: "/trades/$tradeId" });
	if (isError)
		return (
			<Button variant="ghost" size="sm" onClick={() => refetch()}>
				Your list did not load. Try again
			</Button>
		);
	if (!data) return null;
	const openTrade = (id: number | null) => {
		if (id !== null)
			navigate({ params: { tradeId: String(id) }, search: (prev) => prev });
	};
	const arrows = [
		{ label: "Previous trade", id: data.previousId, Icon: ChevronUp },
		{ label: "Next trade", id: data.nextId, Icon: ChevronDown },
	];
	return (
		<nav aria-label="Trades in this list" className="flex items-center gap-1">
			<span className="mr-1 whitespace-nowrap text-faint">
				{data.position} of {data.total}
			</span>
			{arrows.map(({ label, id, Icon }) => (
				<Button
					key={label}
					variant="ghost"
					size="icon"
					aria-label={label}
					// Not `disabled`, which would drop the focus of a keyboard user at the end of the list.
					aria-disabled={id === null}
					className="aria-disabled:cursor-default aria-disabled:opacity-45 aria-disabled:hover:bg-transparent"
					onClick={() => openTrade(id)}
				>
					<Icon strokeWidth={1.5} />
				</Button>
			))}
		</nav>
	);
}
