import { useQuery } from "@tanstack/react-query";
import { useAnalysisScope } from "@/hooks/use-analysis-scope";
import type { ScopeSearch } from "@/lib/journal-search";
import { QueryKey } from "@/lib/query-keys";
import { getAdvancedAnalytics } from "@/server/getAdvancedAnalytics";
import { getAnalytics } from "@/server/getAnalytics";

const ADVANCED_STALE_MS = 5 * 60 * 1000;

export function useDashboardAnalytics(search: ScopeSearch) {
	const { scope: rangeInput, enabled } = useAnalysisScope(search);

	const summary = useQuery({
		queryKey: [QueryKey.Analytics, rangeInput],
		queryFn: () => getAnalytics({ data: rangeInput }),
		enabled,
	});
	const advanced = useQuery({
		queryKey: [QueryKey.AdvancedAnalytics, rangeInput],
		queryFn: () => getAdvancedAnalytics({ data: rangeInput }),
		staleTime: ADVANCED_STALE_MS,
		enabled,
	});

	return { summary, advanced, scope: rangeInput };
}
