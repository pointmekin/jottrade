import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { useMoney } from "@/hooks/use-money";
import {
	invalidateAccountEntryQueries,
	invalidateTradeQueries,
} from "@/lib/query-keys";
import { commitImport } from "@/server/importActions";

/** Saves a staged import, and offers the way back. */
export function useCommitImport(
	onSuccess: (receipt: Awaited<ReturnType<typeof commitImport>>) => void,
) {
	const { formatMoneyWithCode } = useMoney();
	const queryClient = useQueryClient();
	const navigate = useNavigate();
	return useMutation({
		mutationFn: commitImport,
		onSuccess: (receipt) => {
			invalidateTradeQueries(queryClient);
			invalidateAccountEntryQueries(queryClient);
			const change = formatMoneyWithCode(
				Number(receipt.summary.accountDelta),
				receipt.sourceCurrency,
				{ signed: true },
			);
			toast.success(`Import applied. Account change ${change}.`, {
				duration: 10_000,
				action: {
					label: "See or undo",
					onClick: () =>
						navigate({ to: "/settings/data", search: { batch: receipt.id } }),
				},
			});
			onSuccess(receipt);
		},
	});
}
