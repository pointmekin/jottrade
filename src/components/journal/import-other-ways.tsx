import { Link } from "@tanstack/react-router";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TRADE_REQUIRED_HEADERS } from "@/lib/trade-import";
import { AdjustmentImportZone } from "./AdjustmentImportZone";
import { ImportZone } from "./ImportZone";

const TAB_CLASS = "min-w-0 whitespace-normal text-xs sm:text-sm";

/** The two CSV files that the statement replaced. */
export function ImportOtherWays({ onDone }: { onDone: () => void }) {
	return (
		<div className="space-y-4">
			<Tabs defaultValue="trades">
				<TabsList className="grid h-auto w-full grid-cols-2">
					<TabsTrigger className={TAB_CLASS} value="trades">
						Trade history CSV
					</TabsTrigger>
					<TabsTrigger className={TAB_CLASS} value="adjustments">
						Adjustment CSV
					</TabsTrigger>
				</TabsList>
				{/* A fixed body height keeps the dialog still when the tab changes. */}
				<div className="mt-4 h-[26rem] overflow-y-auto">
					<TabsContent value="trades" className="space-y-3">
						<p className="text-xs leading-5 text-muted-foreground">
							In Exness History of orders, choose the account and date range,
							download the trade CSV, then upload it here. Required columns:{" "}
							{TRADE_REQUIRED_HEADERS.join(", ")}. Only buy and sell trades
							import.
						</p>
						<ImportZone onSuccess={onDone} />
					</TabsContent>
					<TabsContent value="adjustments">
						<AdjustmentImportZone onSuccess={onDone} />
					</TabsContent>
				</div>
			</Tabs>
			<p className="text-sm">
				<Link
					to="/settings/brokers"
					className="underline-offset-4 hover:underline"
				>
					Sync from a broker
				</Link>
			</p>
		</div>
	);
}
