import {
	queryOptions,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import type { CsvFormat, SavedFormat } from "@/lib/csv-format";
import { QueryKey } from "@/lib/query-keys";
import {
	deleteImportFormat,
	getImportFormats,
	renameImportFormat,
	saveImportFormat,
} from "@/server/importFormatActions";

export const importFormatsQuery = queryOptions({
	queryKey: [QueryKey.ImportFormats],
	queryFn: (): Promise<SavedFormat[]> => getImportFormats(),
});

export const useImportFormats = () => useQuery(importFormatsQuery);

function useFormatChange<Input>(change: (input: Input) => Promise<unknown>) {
	const client = useQueryClient();
	return useMutation({
		mutationFn: change,
		onSettled: () =>
			client.invalidateQueries({ queryKey: importFormatsQuery.queryKey }),
	});
}

export const useSaveImportFormat = () =>
	useFormatChange((data: { name: string; format: CsvFormat }) =>
		saveImportFormat({ data }),
	);
export const useRenameImportFormat = () =>
	useFormatChange((data: { id: number; name: string }) =>
		renameImportFormat({ data }),
	);
export const useDeleteImportFormat = () =>
	useFormatChange((id: number) => deleteImportFormat({ data: { id } }));
