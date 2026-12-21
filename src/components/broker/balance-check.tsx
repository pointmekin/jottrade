import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { AccountEntryKind } from "@/lib/account-entry";
import { type BrokerConnectionView, reviewRows } from "@/lib/broker-connection";
import { formatMoney } from "@/lib/currency";
import { invalidateAccountEntryQueries } from "@/lib/query-keys";
import { addCashFlow } from "@/server/cashFlowActions";

const MINUTE_MS = 60_000;

/** Shows if the journal adds up to the balance that Exness reports. */
export function BalanceCheck({
	connection,
}: {
	connection: BrokerConnectionView;
}) {
	const { account, balanceDifference, firstActivityAt } = connection;
	if (!account || balanceDifference === null) return null;
	const difference = Number(balanceDifference);
	if (difference === 0)
		return (
			<p className="text-sm text-muted-foreground">
				The journal matches the Exness balance.
			</p>
		);
	const amount = formatMoney(Math.abs(difference), account.currency);
	return (
		<div className="space-y-2 rounded-md border border-border bg-muted/40 p-3 text-sm">
			<p>
				The journal is {amount} {difference > 0 ? "below" : "above"} the Exness
				balance.
			</p>
			{reviewRows(connection) > 0 ? (
				<p className="text-muted-foreground">
					Decide the records above first. They can explain the difference.
				</p>
			) : (
				<>
					<p className="text-muted-foreground">
						Exness offers only the last 30 days. If the difference comes from
						before that, record it as the opening balance, or import the older
						trades from a CSV file.
					</p>
					<OpeningBalanceButton
						portfolioId={connection.portfolioId}
						difference={difference}
						firstActivityAt={firstActivityAt ?? account.capturedAt}
					/>
				</>
			)}
		</div>
	);
}

function OpeningBalanceButton({
	portfolioId,
	difference,
	firstActivityAt,
}: {
	portfolioId: number;
	difference: number;
	firstActivityAt: string;
}) {
	const queryClient = useQueryClient();
	const record = useMutation({
		mutationFn: () =>
			addCashFlow({
				data: {
					portfolioId,
					amount: difference,
					kind:
						difference > 0
							? AccountEntryKind.Deposit
							: AccountEntryKind.Withdrawal,
					occurredAt: new Date(
						Date.parse(firstActivityAt) - MINUTE_MS,
					).toISOString(),
					note: "Opening balance before the Exness sync",
				},
			}),
		onSuccess: () => {
			invalidateAccountEntryQueries(queryClient);
			toast.success("Opening balance recorded");
		},
		onError: (error) => toast.error(error.message),
	});
	return (
		<Button
			variant="outline"
			size="sm"
			disabled={record.isPending}
			onClick={() => record.mutate()}
		>
			{record.isPending ? "Saving…" : "Record as opening balance"}
		</Button>
	);
}
