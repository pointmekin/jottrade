/**
 * The dollars of a price move of 1.00 for one contract, and the smallest price move
 * of an outright trade. From the contract specifications of CME Group.
 */
const FUTURES = new Map<string, readonly [pointValue: number, tick: string]>([
	["ES", [50, "0.25"]],
	["MES", [5, "0.25"]],
	["NQ", [20, "0.25"]],
	["MNQ", [2, "0.25"]],
	["YM", [5, "1"]],
	["MYM", [0.5, "1"]],
	["RTY", [50, "0.1"]],
	["M2K", [5, "0.1"]],
	["CL", [1000, "0.01"]],
	["QM", [500, "0.025"]],
	["MCL", [100, "0.01"]],
	["NG", [10_000, "0.001"]],
	["RB", [42_000, "0.0001"]],
	["HO", [42_000, "0.0001"]],
	["GC", [100, "0.1"]],
	["MGC", [10, "0.1"]],
	["SI", [5000, "0.005"]],
	["SIL", [1000, "0.005"]],
	["HG", [25_000, "0.0005"]],
	["PL", [50, "0.1"]],
	["ZB", [1000, "0.03125"]],
	["UB", [1000, "0.03125"]],
	["ZN", [1000, "0.015625"]],
	["TN", [1000, "0.015625"]],
	["ZF", [1000, "0.0078125"]],
	["ZT", [2000, "0.00390625"]],
	// Grains and livestock have prices in cents, so a move of 1.00 is one cent.
	["ZC", [50, "0.25"]],
	["ZS", [50, "0.25"]],
	["ZW", [50, "0.25"]],
	["ZL", [600, "0.01"]],
	["ZM", [100, "0.1"]],
	["HE", [400, "0.025"]],
	["LE", [400, "0.025"]],
	["GF", [500, "0.025"]],
	["6A", [100_000, "0.00005"]],
	["6B", [62_500, "0.0001"]],
	["6C", [100_000, "0.00005"]],
	["6E", [125_000, "0.00005"]],
	["6J", [12_500_000, "0.0000005"]],
	["6N", [100_000, "0.00005"]],
	["6S", [125_000, "0.00005"]],
]);

/** Without a contract month, each of these is more likely the stock or the fund. */
const LIKELY_STOCKS = new Set([
	"NG",
	"SI",
	"SIL",
	"HG",
	"PL",
	"ZS",
	"ZM",
	"HE",
	"LE",
	"GF",
]);

const EXCHANGE_PREFIX = /^[A-Z_]+:/;
const CONTINUOUS = /\d!$/;
const CONTRACT_MONTH = /(?:[FGHJKMNQUVXZ](?:\d{1,2}|20\d{2})| \d{2}-\d{2})$/;

type Future = {
	root: string;
	pointValue: string;
	tickSize: string;
	isCertain: boolean;
};

/** Reads ES, /ES, ES1!, CME_MINI:ES1!, ESZ6, ESZ2026 and "ES 12-26". */
export function findFuture(symbol: string): Future | null {
	const text = symbol.trim().toUpperCase().replace(EXCHANGE_PREFIX, "");
	const name = text.replace(/^[/@]/, "").replace(CONTINUOUS, "");
	const isMarked = name !== text;
	for (const root of [name, name.replace(CONTRACT_MONTH, "")]) {
		const contract = FUTURES.get(root);
		if (contract)
			return {
				root,
				pointValue: String(contract[0]),
				tickSize: contract[1],
				isCertain: isMarked || root !== name || !LIKELY_STOCKS.has(root),
			};
	}
	return null;
}
