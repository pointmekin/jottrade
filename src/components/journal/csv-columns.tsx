import {
	type CsvFormat,
	FIELD_LABEL,
	FileField,
	REQUIRED_FIELDS,
} from "@/lib/csv-format";
import { needsTimeColumn, samplesOf } from "@/lib/csv-guess";
import type { CsvTable } from "@/lib/csv-table";
import { CsvChoice } from "./csv-choice";

const GROUPS: { title: string; fields: FileField[] }[] = [
	{
		title: "Every trade needs these",
		fields: [
			FileField.Symbol,
			FileField.Side,
			FileField.EntryDate,
			FileField.EntryTime,
			FileField.EntryPrice,
			FileField.Size,
		],
	},
	{
		title: "The close and the result",
		fields: [
			FileField.ExitDate,
			FileField.ExitTime,
			FileField.ExitPrice,
			FileField.Result,
			FileField.Commission,
			FileField.Fees,
			FileField.Swap,
		],
	},
	{
		title: "If the file has them",
		fields: [
			FileField.Stop,
			FileField.Target,
			FileField.Ticket,
			FileField.Status,
			FileField.Account,
			FileField.Currency,
		],
	},
];
const DATE_OF: Partial<Record<FileField, FileField>> = {
	[FileField.EntryTime]: FileField.EntryDate,
	[FileField.ExitTime]: FileField.ExitDate,
};

/** Which column of the file is which fact of a trade. */
export function CsvColumns({
	table,
	columns,
	onChange,
}: {
	table: CsvTable;
	columns: CsvFormat["columns"];
	onChange: (columns: CsvFormat["columns"]) => void;
}) {
	const options = table.labels.map((label) => [label, label] as const);
	const used = new Set(Object.values(columns));
	const spare = table.labels.filter((label) => !used.has(label));
	// A date that has its own time needs no second column.
	const isShown = (field: FileField) => {
		const date = DATE_OF[field];
		return (
			!date ||
			columns[field] !== undefined ||
			needsTimeColumn(table, columns[date])
		);
	};
	const detailOf = (label: string | undefined) => {
		const samples = label ? samplesOf(table, label) : [];
		return samples.length ? samples.join(", ") : undefined;
	};
	return (
		<section aria-label="Columns" className="space-y-4">
			{GROUPS.map(({ title, fields }) => (
				<fieldset key={title} className="rounded-lg bg-side p-4">
					<legend className="float-left mb-3 w-full text-sm font-medium">
						{title}
					</legend>
					<div className="clear-both grid gap-x-4 gap-y-3 sm:grid-cols-2">
						{fields.filter(isShown).map((field) => (
							<CsvChoice
								key={field}
								label={FIELD_LABEL[field]}
								empty="Not in this file"
								options={options}
								value={columns[field] ?? null}
								detail={detailOf(columns[field])}
								isMissing={REQUIRED_FIELDS.includes(field) && !columns[field]}
								onChange={(label) =>
									onChange({ ...columns, [field]: label ?? undefined })
								}
							/>
						))}
					</div>
				</fieldset>
			))}
			{spare.length > 0 && (
				<p className="text-xs break-words text-muted-foreground">
					Not used: {spare.join(", ")}.
				</p>
			)}
		</section>
	);
}
