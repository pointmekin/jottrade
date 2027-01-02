import { useMutation, useQueryClient } from "@tanstack/react-query";
import { LogIn, LogOut, Pencil, Trash2 } from "lucide-react";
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
import type { ExecutionFill } from "@/db/positions";
import { useDayClock } from "@/hooks/use-day-clock";
import { useMoney } from "@/hooks/use-money";
import type { FormatMoney } from "@/lib/currency";
import { toDateTimeLocalValue } from "@/lib/date";
import { formatInstrumentPrice } from "@/lib/instrument-price";
import { formatEntryDate } from "@/lib/journal-format";
import {
	ExecutionKind,
	formatQuantity,
	type PositionStep,
} from "@/lib/position";
import { invalidateTradeQueries } from "@/lib/query-keys";
import { cn } from "@/lib/utils";
import { deleteExecution } from "@/server/positionActions";
import type { FillDraft } from "./execution-form";

const FILL_KIND = {
	[ExecutionKind.Entry]: { label: "Entry", Icon: LogIn },
	[ExecutionKind.Exit]: { label: "Exit", Icon: LogOut },
} as const;

export type FillContext = {
	symbol: string;
	tradeId: number;
	revision: number;
	unit: string;
	currency: string;
	isEditable: boolean;
	onEdit: (draft: FillDraft) => void;
};

function stepState(
	step: PositionStep,
	{ unit, currency, symbol }: FillContext,
	formatMoney: FormatMoney,
) {
	const money = (value: number) =>
		formatMoney(value, currency, { signed: true });
	// The page shows the result of a closed trade at the top.
	if (step.remainingQty === 0) return null;
	// With one entry, the row itself already says the size and the price.
	const isFirstEntry =
		step.fill.kind === ExecutionKind.Entry &&
		Number(step.fill.quantity) === step.remainingQty;
	if (isFirstEntry) return null;
	const open = `Open ${formatQuantity(step.remainingQty)} ${unit}, average ${formatInstrumentPrice(step.averageEntryPrice, symbol)}`;
	return step.cumulativeRealizedPnl === 0
		? open
		: `${open}, realized ${money(step.cumulativeRealizedPnl)}`;
}

export function FillRow({
	step,
	context,
	isFirst,
}: {
	step: PositionStep;
	context: FillContext;
	/** Its labels are the column heads of the rows below it. */
	isFirst: boolean;
}) {
	const { formatMoney } = useMoney();
	const { timeZone } = useDayClock();
	const fill = step.fill as ExecutionFill;
	const { label: kind, Icon } = FILL_KIND[fill.kind];
	const time = formatEntryDate(fill.executedAt, timeZone);
	const label = `${kind} at ${time}`;
	const state = stepState(step, context, formatMoney);
	return (
		<li
			className="flex items-start gap-3 py-3 first:pt-0 last:pb-0"
			aria-label={label}
		>
			<span
				aria-hidden="true"
				className="flex size-8 shrink-0 items-center justify-center rounded-md bg-field"
			>
				<Icon strokeWidth={1.5} className="size-4" />
			</span>
			<div className="min-w-0 flex-1 space-y-2">
				<div className="grid gap-x-4 gap-y-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
					<p>
						<span className="block font-medium">{kind}</span>{" "}
						<span className="block text-sm text-muted-foreground">{time}</span>
					</p>
					<dl className="flex flex-wrap gap-x-4 gap-y-2 sm:grid sm:grid-cols-[1.4fr_1fr_1fr] sm:gap-x-3">
						<FillValue
							hasLabel={isFirst}
							label="Price"
							value={formatInstrumentPrice(fill.price, context.symbol)}
						/>
						<FillValue
							hasLabel={isFirst}
							label="Size"
							value={`${formatQuantity(Number(fill.quantity))} ${context.unit}`}
						/>
						<FillValue
							hasLabel={isFirst}
							label="Fee"
							value={formatMoney(Number(fill.fees || 0), context.currency)}
						/>
					</dl>
				</div>
				{state && <p className="text-sm text-muted-foreground">{state}</p>}
			</div>
			{context.isEditable && fill.id && (
				<div className="flex shrink-0 gap-1">
					<Button
						type="button"
						variant="ghost"
						size="icon"
						aria-label={`Edit ${label}`}
						onClick={() =>
							context.onEdit({
								title: "Edit fill",
								executionId: fill.id,
								values: {
									kind: fill.kind,
									executedAt: toDateTimeLocalValue(new Date(fill.executedAt)),
									price: fill.price,
									quantity: fill.quantity,
									fees: fill.fees ?? "",
									exitQuoteToAccountRate: fill.exitQuoteToAccountRate ?? "",
								},
							})
						}
					>
						<Pencil className="size-4" />
					</Button>
					<DeleteFillButton
						executionId={fill.id}
						label={label}
						context={context}
					/>
				</div>
			)}
		</li>
	);
}

function FillValue({
	label,
	value,
	hasLabel,
}: {
	label: string;
	value: string;
	/** On a phone the values wrap, so each one keeps its label. */
	hasLabel: boolean;
}) {
	return (
		<div className="min-w-0">
			<dt
				className={cn(
					"text-sm text-muted-foreground",
					!hasLabel && "sm:sr-only",
				)}
			>
				{label}
			</dt>
			<dd className="break-words">{value}</dd>
		</div>
	);
}

function DeleteFillButton({
	executionId,
	label,
	context,
}: {
	executionId: number;
	label: string;
	context: FillContext;
}) {
	const queryClient = useQueryClient();
	const [isOpen, setIsOpen] = useState(false);
	const remove = useMutation({
		mutationFn: () =>
			deleteExecution({
				data: {
					tradeId: context.tradeId,
					expectedRevision: context.revision,
					executionId,
				},
			}),
		onSuccess: async () => {
			await invalidateTradeQueries(queryClient);
			setIsOpen(false);
		},
	});
	return (
		<AlertDialog
			open={isOpen}
			onOpenChange={(next) => {
				if (remove.isPending) return;
				if (next) remove.reset();
				setIsOpen(next);
			}}
		>
			<AlertDialogTrigger asChild>
				<Button
					type="button"
					variant="ghost"
					size="icon"
					aria-label={`Delete ${label}`}
					className="text-destructive hover:text-destructive"
				>
					<Trash2 className="size-4" />
				</Button>
			</AlertDialogTrigger>
			<AlertDialogContent className="border-border bg-popover text-popover-foreground">
				<AlertDialogHeader>
					<AlertDialogTitle>Delete this fill?</AlertDialogTitle>
					<AlertDialogDescription>
						{label}. The totals update from the other fills.
					</AlertDialogDescription>
				</AlertDialogHeader>
				{remove.error && (
					<p role="alert" className="text-sm text-warning">
						{remove.error.message}
					</p>
				)}
				<AlertDialogFooter>
					<AlertDialogCancel disabled={remove.isPending}>
						Cancel
					</AlertDialogCancel>
					<AlertDialogAction
						variant="destructive"
						disabled={remove.isPending}
						onClick={(event) => {
							event.preventDefault();
							remove.mutate();
						}}
					>
						{remove.isPending ? "Deleting…" : "Delete fill"}
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}
