import { type Evidence, type FileFacts, looksLikeFills } from "@/lib/csv-facts";
import {
	CostSign,
	type CsvFormat,
	DateOrder,
	DecimalSign,
	FileField,
	hasCosts,
	isMatched,
	ResultBasis,
	RowKind,
	SideWord,
	SizeUnit,
} from "@/lib/csv-format";
import { unknownSides } from "@/lib/csv-sides";
import { readAmount, readFileTime } from "@/lib/csv-values";
import { ZONES } from "@/lib/csv-zones";
import { CsvChoice } from "./csv-choice";

type AnswerProps = {
	format: CsvFormat;
	facts: FileFacts;
	onChange: (patch: Partial<CsvFormat>) => void;
};

const DAY = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "long",
	year: "numeric",
	timeZone: "UTC",
});
const SIDE_OPTIONS = [
	[SideWord.Long, "Long"],
	[SideWord.Short, "Short"],
	[SideWord.LeaveOut, "Not a trade, leave out"],
] as const;
const SIZE_OPTIONS = [
	[SizeUnit.Native, "Lots, contracts or shares"],
	[SizeUnit.Units, "Units: 100,000 is one lot of a forex pair"],
] as const;
const SIGN_OPTIONS = [
	[CostSign.Cost, "5.00 is a cost"],
	[CostSign.Signed, "-5.00 is a cost"],
] as const;
const BASIS_OPTIONS = [
	[ResultBasis.AfterFees, "After fees"],
	[ResultBasis.BeforeFees, "Before fees"],
] as const;
const ROW_OPTIONS = [
	[RowKind.Trades, "A whole trade"],
	[RowKind.Fills, "One fill, a part of a trade"],
] as const;

const proofText = <Value,>({ proofs }: Evidence<Value>) => {
	const proof = proofs.at(0)?.proof;
	return proof && `Row ${proof.rowNumber} shows it: ${proof.text}`;
};

function dayText(example: string, order: DateOrder) {
	const at = readFileTime(example, "", order, "UTC")?.instants[0];
	return at ? DAY.format(new Date(at)) : "not a date";
}

export function ClockAnswers({ format, facts, onChange }: AnswerProps) {
	const { dateOrder } = facts;
	const example = dateOrder.example ?? dateOrder.proofs.at(0)?.proof.text ?? "";
	const isProven = dateOrder.proofs.length > 0;
	return (
		<>
			{facts.needsTimeZone && (
				<CsvChoice
					label="Time zone of the file"
					detail="The clock of your platform, which can differ from yours"
					options={ZONES}
					value={format.timeZone}
					isMissing={!format.timeZone}
					onChange={(timeZone) => onChange({ timeZone })}
				/>
			)}
			{dateOrder.isNeeded && isProven && (
				<Proven
					label="Order of the date"
					value={
						format.dateOrder === DateOrder.DayFirst
							? "The day first"
							: "The month first"
					}
					proof={proofText(dateOrder)}
				/>
			)}
			{dateOrder.isNeeded && !isProven && (
				<CsvChoice
					label={`What is ${example.split(/[ T]/)[0]}?`}
					options={Object.values(DateOrder).map(
						(order) => [order, dayText(example, order)] as const,
					)}
					value={format.dateOrder}
					isMissing={!format.dateOrder}
					onChange={(order) => onChange({ dateOrder: order })}
				/>
			)}
		</>
	);
}

/** An answer that the file gives, so there is no question. */
function Proven({
	label,
	value,
	proof,
}: {
	label: string;
	value: string;
	proof?: string;
}) {
	return (
		<div className="space-y-1 text-sm">
			<p>{label}</p>
			<p className="flex h-8 items-center text-muted-foreground pointer-coarse:h-11">
				{value}
			</p>
			{proof && <p className="text-xs text-muted-foreground">{proof}</p>}
		</div>
	);
}

function NumberAnswers({ format, facts, onChange }: AnswerProps) {
	const { decimalSign } = facts;
	const { example } = decimalSign;
	const isProven = decimalSign.proofs.length > 0;
	const hasFees =
		isMatched(format, FileField.Commission) ||
		isMatched(format, FileField.Fees);
	return (
		<>
			{decimalSign.isNeeded && isProven && (
				<Proven
					label="Decimal sign"
					value={
						format.decimalSign === DecimalSign.Comma
							? "A comma: 1,5"
							: "A point: 1.5"
					}
					proof={proofText(decimalSign)}
				/>
			)}
			{decimalSign.isNeeded && !isProven && example && (
				<CsvChoice
					label={`How much is ${example}?`}
					options={Object.values(DecimalSign).map(
						(sign) => [sign, readAmount(example, sign) ?? ""] as const,
					)}
					value={format.decimalSign}
					isMissing={!format.decimalSign}
					onChange={(sign) => onChange({ decimalSign: sign })}
				/>
			)}
			{isMatched(format, FileField.Size) && (
				<CsvChoice
					label="Unit of the size"
					options={SIZE_OPTIONS}
					value={format.sizeUnit}
					onChange={(unit) => onChange({ sizeUnit: unit ?? SizeUnit.Native })}
				/>
			)}
			{hasFees && (
				<CsvChoice
					label="Sign of the fees"
					options={SIGN_OPTIONS}
					value={format.feeSign}
					onChange={(sign) => onChange({ feeSign: sign ?? CostSign.Cost })}
				/>
			)}
			{isMatched(format, FileField.Swap) && (
				<CsvChoice
					label="Sign of the swap or funding"
					options={SIGN_OPTIONS}
					value={format.swapSign}
					onChange={(sign) => onChange({ swapSign: sign ?? CostSign.Cost })}
				/>
			)}
			{isMatched(format, FileField.Result) && hasCosts(format) && (
				<CsvChoice
					label="The result in the file is"
					options={BASIS_OPTIONS}
					value={format.resultBasis}
					isMissing={!format.resultBasis}
					onChange={(resultBasis) => onChange({ resultBasis })}
				/>
			)}
		</>
	);
}

/** One file can have the trades of several accounts. */
export function AccountAnswer({ format, facts, onChange }: AnswerProps) {
	if (facts.accounts.length < 2 && format.account === null) return null;
	return (
		<CsvChoice
			label="Account in the file"
			detail="The rows of the other accounts are left out"
			options={facts.accounts.map((name) => [name, name] as const)}
			value={format.account}
			onChange={(account) => onChange({ account })}
		/>
	);
}

function RowAnswers({ format, facts, onChange }: AnswerProps) {
	const answerSide = (word: string, side: SideWord | null) => {
		const others = Object.entries(format.sideWords).filter(
			([known]) => known !== word,
		);
		onChange({
			sideWords: Object.fromEntries(side ? [...others, [word, side]] : others),
		});
	};
	return (
		<>
			{looksLikeFills(format) && (
				<CsvChoice
					label="One row is"
					options={ROW_OPTIONS}
					value={format.rowKind}
					isMissing={!format.rowKind}
					onChange={(rowKind) => onChange({ rowKind })}
				/>
			)}
			<AccountAnswer format={format} facts={facts} onChange={onChange} />
			{unknownSides(facts.sideWords)
				.slice(0, 12)
				.map((word) => (
					<CsvChoice
						key={word}
						label={`“${word}” is`}
						options={SIDE_OPTIONS}
						value={format.sideWords[word] ?? null}
						onChange={(side) => answerSide(word, side)}
					/>
				))}
		</>
	);
}

/** What the columns do not say. The file answers a question when one of its rows can. */
export function CsvAnswers(props: AnswerProps) {
	return (
		<fieldset className="rounded-lg bg-side p-4">
			<legend className="float-left mb-3 w-full text-sm font-medium">
				How to read the file
			</legend>
			<div className="clear-both grid gap-x-4 gap-y-3 sm:grid-cols-2">
				<ClockAnswers {...props} />
				<NumberAnswers {...props} />
				<RowAnswers {...props} />
			</div>
			{!props.facts.hasTimeOfDay && (
				<p className="mt-3 text-xs text-muted-foreground">
					The dates have no time, so each trade gets 00:00.
				</p>
			)}
			{props.format.rowKind === RowKind.Fills && (
				<p role="alert" className="mt-3 text-sm text-warning">
					JotTrade cannot put fills together into trades. Export the closed
					trades or the positions from your platform.
				</p>
			)}
		</fieldset>
	);
}
