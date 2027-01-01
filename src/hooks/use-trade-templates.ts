import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { QueryKey } from "@/lib/query-keys";
import type { TradeTemplate } from "@/lib/trade-template";
import type { AccountRecord } from "@/server/portfolioActions";
import { getTradeTemplates } from "@/server/tradeTemplateActions";

const TEMPLATES_KEY = [QueryKey.TradeTemplates];

export function useTradeTemplates() {
	return useQuery({
		queryKey: TEMPLATES_KEY,
		queryFn: () => getTradeTemplates(),
	});
}

/** The sample account has its own templates, so an invented one never fills a real trade. */
export const templatesOf = (
	templates: TradeTemplate[] | undefined,
	account: Pick<AccountRecord, "id" | "isSample"> | undefined,
) =>
	account
		? (templates ?? []).filter(
				({ sampleAccountId }) =>
					sampleAccountId === (account.isSample ? account.id : null),
			)
		: [];

export const defaultTemplateOf = (
	templates: TradeTemplate[],
	accountId: number,
) =>
	templates.find(({ defaultAccountIds }) =>
		defaultAccountIds.includes(accountId),
	);

export function useTemplateChange<Variables, Result>(
	run: (variables: Variables) => Promise<Result>,
) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: run,
		onSuccess: () => queryClient.invalidateQueries({ queryKey: TEMPLATES_KEY }),
	});
}
