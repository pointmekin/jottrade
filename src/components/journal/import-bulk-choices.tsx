import { Button } from "@/components/ui/button";
import { bulkChoices } from "@/lib/csv-review";
import type { ImportDecision, ImportPreviewRow } from "@/lib/import-batch";

/** One press for many rows that ask the same thing, for example a file read in another time zone. */
export function ImportBulkChoices({
	rows,
	decisions,
	onDecide,
}: {
	rows: ImportPreviewRow[];
	decisions: Record<number, ImportDecision>;
	onDecide: (decisions: Record<number, ImportDecision>) => void;
}) {
	const choices = bulkChoices(rows, decisions);
	if (!choices.length) return null;
	return (
		<fieldset className="rounded-lg bg-field p-3">
			<legend className="float-left w-full text-sm">
				For all the rows that need an answer:
			</legend>
			<div className="clear-both flex flex-wrap gap-2 pt-2">
				{choices.map(({ label, decisions: chosen }) => (
					<Button
						key={label}
						size="sm"
						variant="outline"
						onClick={() =>
							onDecide(
								Object.fromEntries(
									chosen.map((item) => [item.rowNumber, item]),
								),
							)
						}
					>
						{label}
					</Button>
				))}
			</div>
		</fieldset>
	);
}
