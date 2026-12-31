import { Link } from "@tanstack/react-router";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AdjustmentImportZone } from "./AdjustmentImportZone";
import { ImportZone } from "./ImportZone";

const TAB_CLASS = "min-w-0 whitespace-normal text-xs sm:text-sm";

/** The files: the trades from any platform, and the two CSV files of Exness that the statement replaced. */
export function ImportOtherWays({ onDone }: { onDone: () => void }) {
	return (
		<div className="space-y-4">
			<Tabs defaultValue="trades">
				<TabsList className="grid h-auto w-full grid-cols-2">
					<TabsTrigger className={TAB_CLASS} value="trades">
						Trade history
					</TabsTrigger>
					<TabsTrigger className={TAB_CLASS} value="adjustments">
						Adjustment CSV
					</TabsTrigger>
				</TabsList>
				{/* The least height keeps the dialog still when the tab changes. */}
				<div className="mt-4 min-h-[26rem]">
					<TabsContent value="trades" className="space-y-3">
						<div className="space-y-2 text-xs leading-5 text-muted-foreground">
							<p>
								<span className="text-foreground">MetaTrader 5:</span> on a
								computer, open the History tab and choose the period.
								Right-click a row, then choose Report and Open XML (MS Office
								Excel). HTML works too. JotTrade knows the columns.
							</p>
							<p>
								<span className="text-foreground">Interactive Brokers:</span> in
								Client Portal, open {"Performance & Reports"}, then Flex
								Queries, and add an Activity Flex Query. Click the section
								Trades, choose Executions and Select All, and choose the format
								CSV. Then run it for your period. JotTrade makes trades from the
								fills.
							</p>
							<p>
								<span className="text-foreground">Another platform:</span>{" "}
								export your closed trades as a CSV file. JotTrade knows the
								trade CSV of Exness (History of orders). For another file, you
								say which column is which, and JotTrade keeps it for the next
								time.
							</p>
						</div>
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
