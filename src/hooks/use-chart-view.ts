import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChartView } from "@/lib/chart-view";
import { QueryKey } from "@/lib/query-keys";
import { getChartView, updateChartView } from "@/server/chartPreferenceActions";

const VIEW_KEY = [QueryKey.ChartView];

export function useChartView(enabled = true) {
	return useQuery({
		queryKey: VIEW_KEY,
		queryFn: () => getChartView(),
		enabled,
		// The candles wait for this answer.
		retry: 1,
	});
}

/** The chart changes at once. When the save fails, the saved choice comes back. */
export function useSaveChartView() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (view: ChartView) => updateChartView({ data: { view } }),
		// One save at a time, so the last choice is the one that stays.
		scope: { id: QueryKey.ChartView },
		onMutate: async (view) => {
			await queryClient.cancelQueries({ queryKey: VIEW_KEY });
			const previous = queryClient.getQueryData<ChartView>(VIEW_KEY);
			queryClient.setQueryData(VIEW_KEY, view);
			return { previous };
		},
		onError: (_error, _view, context) => {
			queryClient.setQueryData(
				VIEW_KEY,
				context?.previous ?? ChartView.JotTrade,
			);
			void queryClient.invalidateQueries({ queryKey: VIEW_KEY });
		},
	});
}
