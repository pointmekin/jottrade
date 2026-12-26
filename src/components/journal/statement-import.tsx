import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAccounts } from "@/hooks/use-accounts";
import { useCommitImport } from "@/hooks/use-commit-import";
import { invalidateImportQueries } from "@/lib/query-keys";
import { readStatementPdf } from "@/lib/read-statement-pdf";
import { stageStatement } from "@/server/statementActions";
import { StatementDropZone } from "./statement-drop-zone";
import { StatementGuide } from "./statement-guide";
import { type StagedStatement, StatementPreview } from "./statement-preview";

/** One Exness statement brings the trades, the deposits and the dividends together. */
export function StatementImport({ onDone }: { onDone: () => void }) {
	const { activeAccount } = useAccounts();
	const queryClient = useQueryClient();
	const stage = useMutation({
		mutationFn: async ({
			file,
			portfolioId,
		}: {
			file: File;
			portfolioId: number;
		}): Promise<StagedStatement> => {
			const statement = await readStatementPdf(file);
			const staged = await stageStatement({
				data: { portfolioId, fileName: file.name, statement },
			});
			return { statement, ...staged };
		},
		onSuccess: () => invalidateImportQueries(queryClient),
	});
	const commit = useCommitImport(onDone);
	if (stage.data) {
		const { batch } = stage.data;
		return (
			<div className="space-y-3">
				<StatementPreview
					staged={stage.data}
					isSaving={commit.isPending}
					onCancel={() => {
						stage.reset();
						commit.reset();
					}}
					onConfirm={(decisions) =>
						commit.mutate({
							data: { batchId: batch.id, revision: batch.revision, decisions },
						})
					}
					onDone={onDone}
				/>
				{commit.error && (
					<p
						role="alert"
						className="rounded-lg bg-warning-wash p-3 text-sm text-warning"
					>
						{commit.error.message} Nothing was imported.
					</p>
				)}
			</div>
		);
	}
	return (
		<div className="space-y-5">
			<StatementGuide />
			<StatementDropZone
				isReading={stage.isPending}
				isDisabled={!activeAccount}
				error={stage.error?.message}
				onFile={(file) =>
					activeAccount && stage.mutate({ file, portfolioId: activeAccount.id })
				}
			/>
		</div>
	);
}
