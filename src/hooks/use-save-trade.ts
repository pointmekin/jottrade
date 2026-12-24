import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { localDateTimeToIso } from "@/lib/date";
import { invalidateTradeQueries } from "@/lib/query-keys";
import type { TradeCaptureValues } from "@/lib/trade-capture";
import type { AccountRecord } from "@/server/portfolioActions";
import { createTrade } from "@/server/tradeActions";
import { useAccounts } from "./use-accounts";
import type { useRuleCheck } from "./use-rule-check";
import type { useTradeDraft } from "./use-trade-draft";

export function useSaveTrade({
	account,
	draft,
	notifyStored,
	onSuccess,
}: {
	account: AccountRecord | undefined;
	draft: ReturnType<typeof useTradeDraft>;
	notifyStored: ReturnType<typeof useRuleCheck>["notifyStored"];
	onSuccess?: () => void;
}) {
	const client = useQueryClient();
	const { activeAccount } = useAccounts();
	return useMutation({
		mutationFn: (capture: TradeCaptureValues) => {
			if (!account) throw new Error("The reviewed account is unavailable.");
			return createTrade({
				data: {
					...capture,
					portfolioId: account.id,
					entryDate: localDateTimeToIso(capture.entryDate),
					exitDate: capture.exitDate
						? localDateTimeToIso(capture.exitDate)
						: undefined,
					clientDraftId: draft.draftId,
				},
			});
		},
		onSuccess: async ({ ruleCheck }) => {
			notifyStored(ruleCheck);
			draft.logged();
			await invalidateTradeQueries(client);
			const isElsewhere = account && account.id !== activeAccount?.id;
			toast.success(
				isElsewhere
					? `Trade saved to ${account.name}`
					: "Trade saved to journal",
			);
			onSuccess?.();
		},
	});
}
