import { Copy } from "lucide-react";
import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { useAccounts } from "@/hooks/use-accounts";
import { openLogTrade } from "@/lib/log-trade-store";
import type { Trade } from "@/lib/trade";
import { duplicateOf } from "@/lib/trade-template";

/** Opens Log trade with the same kind of trade. It saves nothing. */
export function DuplicateTradeButton({
	trade,
	children,
	...props
}: { trade: Trade } & ComponentProps<typeof Button>) {
	const { portfolioId } = trade;
	const { accounts } = useAccounts();
	const account = accounts.find(({ id }) => id === portfolioId);
	if (portfolioId === undefined || account?.archivedAt) return null;
	return (
		<Button
			type="button"
			variant="outline"
			onClick={() => openLogTrade({ ...duplicateOf(trade), portfolioId })}
			{...props}
		>
			{children ?? (
				<>
					<Copy aria-hidden />
					Duplicate
				</>
			)}
		</Button>
	);
}
