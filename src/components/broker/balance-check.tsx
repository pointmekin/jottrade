import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useMoney } from "@/hooks/use-money";
import { AccountEntryKind } from "@/lib/account-entry";
import { BROKER_INFO } from "@/lib/broker";
import {
	type BrokerAccountSnapshot,
	type BrokerConnectionView,
	reviewRows,
} from "@/lib/broker-connection";
import { invalidateAccountEntryQueries } from "@/lib/query-keys";
import { addCashFlow } from "@/server/cashFlowActions";

const MINUTE_MS = 60_000;

/** Shows if the journal adds up to the balance that the broker reports. */
export function BalanceCheck({
	connection,
}: {
	connection: BrokerConnectionView;
}) {
	const { formatMoney } = useMoney();
	const { account, balanceDifference, firstActivityAt } = connection;
	if (!account || balanceDifference === null) return null;
	const { name, history } = BROKER_INFO[connection.broker];
	const difference = Number(balanceDifference);
	if (difference === 0)
		return (
			<p className="text-sm text-muted-foreground">
				The journal matches the {name} balance.
				<OutsideFees account={account} />
			</p>
		);
	const amount = formatMoney(Math.abs(difference), account.currency);
	return (
		<div className="space-y-2 rounded-lg bg-side p-3 text-sm">
			<p>
				The journal is {amount} {difference > 0 ? "below" : "above"} the {name}{" "}
				balance.
				<OutsideFees account={account} />
			</p>
			{reviewRows(connection) > 0 ? (
				<p className="text-muted-foreground">
					Decide the records above first. They can explain the difference.
				</p>
			) : (
				<>
					<p className="text-muted-foreground">
						{name} offers only the last {history}. If the difference comes from
						before that, record it as the opening balance, or import the older
						trades from a CSV file.
					</p>
					<OpeningBalanceButton
						portfolioId={connection.portfolioId}
						difference={difference}
						brokerName={name}
						firstActivityAt={firstActivityAt ?? account.capturedAt}
					/>
				</>
			)}
		</div>
	);
}

/** Without this line, a user who pays fees in BNB sees a P&L that the dollar balance does not explain. */
function OutsideFees({ account }: { account: BrokerAccountSnapshot }) {
	const { formatMoney } = useMoney();
	const fees = Math.abs(Number(account.outsideFees ?? 0));
	if (fees === 0) return null;
	return (
		<>
			{" "}
			Fees of {formatMoney(fees, account.currency)} that you paid in BNB reduce
			the P&L, not this balance.
		</>
	);
}

function OpeningBalanceButton({
	portfolioId,
	difference,
	brokerName,
	firstActivityAt,
}: {
	portfolioId: number;
	difference: number;
	brokerName: string;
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
					note: `Opening balance before the ${brokerName} sync`,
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
