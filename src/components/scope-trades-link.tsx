import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useScopeSearch } from "@/hooks/use-scope-search";
import type { ScopeSearch } from "@/lib/journal-search";
import { TradeStatus } from "@/lib/trade";

/** Opens the closed trades of the scope in the address, cut further by `search`. */
export function ScopeTradesLink({
	search,
	children,
}: {
	search?: Partial<ScopeSearch>;
	children: ReactNode;
}) {
	const scope = useScopeSearch();
	return (
		<Link
			to="/trades"
			search={{ ...scope, status: TradeStatus.Closed, ...search }}
			className="touch-area rounded-sm underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
		>
			{children}
		</Link>
	);
}
