import { contractDefaults, type SavedSymbol } from "./contract";
import { CostSign, FileField, hasCosts, ResultBasis } from "./csv-format";
import { money, type Reader } from "./csv-reader";
import { priceReturnPercent } from "./finance";
import type { BrokerTrade } from "./import-batch";
import { subtractImportMoney, sumImportMoney } from "./import-values";
import { calculateManualPnl } from "./pnl-context";
import type { TradeSide } from "./trade";

export type FileContext = {
	accountCurrency: string;
	savedSymbols: SavedSymbol[];
	source: string;
};
/** What the trade cost, as a signed amount: -5 is a cost. Null when the file has no such column. */
export function readCosts(reader: Reader, accountCurrency: string) {
	const { format } = reader;
	const signed = (field: FileField, sign: CostSign) => {
		if (!format.columns[field]) return null;
		const value = money(reader, field, accountCurrency) ?? "0";
		return sign === CostSign.Signed ? value : subtractImportMoney("0", value);
	};
	const fees = [FileField.Commission, FileField.Fees].flatMap(
		(field) => signed(field, format.feeSign) ?? [],
	);
	return {
		commission: fees.length ? sumImportMoney(fees) : null,
		swap: signed(FileField.Swap, format.swapSign),
	};
}

type Priced = {
	symbol: string;
	side: TradeSide;
	entryPrice: string;
	quantity: string;
	exitDate: string;
	exitPrice: string;
};

/** The contract of a new trade in this symbol, so a saved symbol counts here too. */
export const contractOf = (symbol: string, savedSymbols: SavedSymbol[]) => {
	const contract = contractDefaults(symbol, savedSymbols);
	return {
		market: contract.market,
		sizeUnit: contract.sizeUnit,
		pointValue: contract.pointValue || undefined,
		confirmedUnitQuoteCurrency:
			contract.confirmedUnitQuoteCurrency || undefined,
	};
};

function calculatedResult(
	reader: Reader,
	trade: Priced,
	costs: string,
	{ accountCurrency, savedSymbols }: FileContext,
) {
	if (reader.issues.length) return null;
	try {
		const { netPnl: gross, pnlCalculationSnapshot } = calculateManualPnl({
			...trade,
			...contractOf(trade.symbol, savedSymbols),
			fees: "0",
			accountCurrency,
		});
		return {
			netPnl: sumImportMoney([gross, costs]),
			profit: null,
			calculation: {
				...pnlCalculationSnapshot,
				feesAccount: subtractImportMoney("0", costs),
			},
		};
	} catch {
		reader.issue(
			FileField.Result,
			`JotTrade cannot calculate the result of ${trade.symbol} in ${accountCurrency}, because it has no exchange rate. Match a column with the result, or leave this row out.`,
		);
		return null;
	}
}

function fileResult(
	reader: Reader,
	costs: string,
	{ accountCurrency }: FileContext,
) {
	const result = money(reader, FileField.Result, accountCurrency) ?? "0";
	const isGross =
		hasCosts(reader.format) &&
		reader.format.resultBasis === ResultBasis.BeforeFees;
	return {
		netPnl: isGross ? sumImportMoney([result, costs]) : result,
		profit: isGross ? result : subtractImportMoney(result, costs),
		calculation: null,
	};
}

export function readResult(
	reader: Reader,
	trade: Omit<Priced, "exitDate" | "exitPrice"> &
		Pick<BrokerTrade, "exitDate" | "exitPrice">,
	costs: string,
	context: FileContext,
) {
	const { exitDate, exitPrice } = trade;
	if (!exitDate || !exitPrice) return null;
	return reader.cell(FileField.Result)
		? fileResult(reader, costs, context)
		: calculatedResult(
				reader,
				{ ...trade, exitDate, exitPrice },
				costs,
				context,
			);
}

export function returnOf(
	side: TradeSide,
	entryPrice: string,
	exitPrice: string | null,
) {
	if (exitPrice === null) return null;
	const percent = priceReturnPercent(
		side,
		Number(entryPrice),
		Number(exitPrice),
	)?.toFixed(2);
	// The database has no -0.00, and an undo compares the stored text.
	return percent === "-0.00" ? "0.00" : (percent ?? null);
}
