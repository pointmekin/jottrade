import { Plus, RefreshCw } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { ExecutionFill } from "@/db/positions";
import { useCurrency } from "@/hooks/use-currency";
import { useMoney } from "@/hooks/use-money";
import { usePositionExecutions } from "@/hooks/use-position-executions";
import { FILLS_SECTION_ID } from "@/lib/fills-section";
import { dataSourceOf } from "@/lib/import-record";
import { formatInstrumentPrice } from "@/lib/instrument-price";
import {
	ExecutionKind,
	formatQuantity,
	type PositionStep,
	positionErrorMessage,
	positionSummary,
} from "@/lib/position";
import type { Trade } from "@/lib/trade";
import { unitOfTrade } from "@/lib/trade-update";
import { ExecutionDrawer, type FillDraft } from "./execution-form";
import { type FillContext, FillRow } from "./position-fill-row";

export function PositionTimeline({
	trade,
	children,
}: {
	trade: Trade;
	/** What stands above the rows, for a position that joins broker rows. */
	children?: ReactNode;
}) {
	const currency = useCurrency();
	const [draft, setDraft] = useState<FillDraft | null>(null);
	const source = dataSourceOf(trade);
	const isImported = source !== undefined;
	const unit = unitOfTrade(trade);
	const query = usePositionExecutions(trade.id);
	const replay = query.data?.replay;
	const steps = replay?.ok ? replay.steps : [];
	const open = positionSummary(steps).open;
	const context: FillContext = {
		symbol: trade.symbol,
		tradeId: trade.id,
		revision: query.data?.editRevision ?? 0,
		unit,
		currency,
		isEditable: !isImported && Boolean(query.data?.isMaterialized),
		onEdit: setDraft,
	};

	return (
		<Panel
			id={FILLS_SECTION_ID}
			title="Fills"
			description={
				source && `These come from ${source}, so you cannot edit them.`
			}
			className="space-y-4"
			actions={
				!isImported &&
				open > 0 && (
					<>
						<Button
							variant="outline"
							onClick={() =>
								setDraft({
									title: "Add entry",
									values: { kind: ExecutionKind.Entry },
								})
							}
						>
							<Plus aria-hidden />
							Add entry
						</Button>
						<Button
							variant="outline"
							onClick={() =>
								setDraft({
									title: "Close part",
									values: {
										kind: ExecutionKind.Exit,
										quantity: String(open),
									},
								})
							}
						>
							Close part
						</Button>
					</>
				)
			}
		>
			{children}
			{query.isLoading && <TimelineSkeleton />}
			{query.isError && <TimelineError onRetry={() => query.refetch()} />}
			{replay && !replay.ok && (
				<p role="alert" className="text-sm text-warning">
					{positionErrorMessage(replay)}
				</p>
			)}
			{replay?.ok && (
				<>
					{/* "The trade" has the totals of a closed position, and one fill is its own total. */}
					{open > 0 && steps.length > 1 && (
						<PositionTotals
							steps={steps}
							unit={unit}
							currency={currency}
							symbol={trade.symbol}
						/>
					)}
					<ol className="divide-y divide-edge">
						{steps.map((step, index) => (
							<FillRow
								key={(step.fill as ExecutionFill).id ?? step.fill.kind}
								step={step}
								context={context}
								isFirst={index === 0}
							/>
						))}
					</ol>
				</>
			)}
			<ExecutionDrawer
				tradeId={trade.id}
				expectedRevision={context.revision}
				unit={unit}
				draft={draft}
				onDone={() => setDraft(null)}
			/>
		</Panel>
	);
}

function PositionTotals({
	symbol,
	steps,
	unit,
	currency,
}: {
	steps: PositionStep[];
	symbol: string;
	unit: string;
	currency: string;
}) {
	const { formatMoney } = useMoney();
	const summary = positionSummary(steps);
	const price = (value: number | null) => formatInstrumentPrice(value, symbol);
	const items = [
		["Entered", `${formatQuantity(summary.entered)} ${unit}`],
		["Closed", `${formatQuantity(summary.closed)} ${unit}`],
		["Open", `${formatQuantity(summary.open)} ${unit}`],
		["Average entry", price(summary.averageEntryPrice)],
		["Average exit", price(summary.averageExitPrice)],
		["Fees allocated", formatMoney(summary.allocatedFees, currency)],
		["Fees not yet allocated", formatMoney(summary.unallocatedFees, currency)],
		["Realized", formatMoney(summary.realizedPnl, currency, { signed: true })],
	];
	const closedPercent = summary.entered
		? (summary.closed / summary.entered) * 100
		: 0;
	return (
		<div className="space-y-4">
			{summary.open > 0 && summary.closed > 0 && (
				<div className="space-y-1.5 text-sm">
					<div
						aria-hidden="true"
						className="h-2 overflow-hidden rounded-full bg-pressed"
					>
						<div
							className="h-full rounded-full bg-foreground/70"
							style={{ width: `${closedPercent}%` }}
						/>
					</div>
					<p className="text-muted-foreground">
						{`${closedPercent.toFixed(0)}% of the position is closed`}
					</p>
				</div>
			)}
			<dl
				aria-label="Position totals"
				className="grid grid-cols-2 gap-x-5 gap-y-3 text-sm sm:grid-cols-4"
			>
				{items.map(([label, value]) => (
					<div key={label} className="min-w-0">
						<dt className="text-muted-foreground">{label}</dt>
						<dd className="text-base break-words">{value}</dd>
					</div>
				))}
			</dl>
		</div>
	);
}

function TimelineSkeleton() {
	return (
		<div className="space-y-2" aria-hidden="true">
			<Skeleton className="h-16 w-full" />
			<Skeleton className="h-20 w-full" />
		</div>
	);
}

function TimelineError({ onRetry }: { onRetry: () => void }) {
	return (
		<div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
			<span className="text-warning">The fills could not be loaded.</span>
			<Button type="button" variant="outline" onClick={onRetry}>
				<RefreshCw className="size-4" />
				Retry
			</Button>
		</div>
	);
}
