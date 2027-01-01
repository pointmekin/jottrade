export const DEFAULT_CURRENCY = "USD";

/** Codes offered in Settings. Any ISO 4217 code still formats correctly. */
export const SUPPORTED_CURRENCIES = [
	"USD",
	"EUR",
	"GBP",
	"JPY",
	"AUD",
	"CAD",
	"CHF",
	"SGD",
	"HKD",
	"THB",
] as const;

export type CurrencyCode = (typeof SUPPORTED_CURRENCIES)[number];

type FormatOptions = {
	signed?: boolean;
	maximumFractionDigits?: number;
};

// Intl rejects an unknown code by throwing, so bad stored data must not break a page.
function safeFormatter(currency: string, options: Intl.NumberFormatOptions) {
	try {
		return new Intl.NumberFormat("en-US", { ...options, currency });
	} catch {
		return new Intl.NumberFormat("en-US", {
			...options,
			currency: DEFAULT_CURRENCY,
		});
	}
}

export function formatMoney(
	value: number,
	currency: string = DEFAULT_CURRENCY,
	{ signed = false, maximumFractionDigits = 2 }: FormatOptions = {},
): string {
	return safeFormatter(currency, {
		style: "currency",
		currencyDisplay: "narrowSymbol",
		minimumFractionDigits: Math.min(2, maximumFractionDigits),
		maximumFractionDigits,
		signDisplay: signed ? "exceptZero" : "auto",
	}).format(value);
}

/** Amount plus the explicit ISO code, for headline figures that must be unambiguous. */
export function formatMoneyWithCode(
	value: number,
	currency: string = DEFAULT_CURRENCY,
	options?: FormatOptions,
): string {
	return `${formatMoney(value, currency, options)} ${currency}`;
}

export type FormatMoney = typeof formatMoney;

/** The same width for each amount, so it does not show how large the amount is. */
export const HIDDEN_AMOUNT = "••••";

const hideText = (amount: string) => {
	const [sign = ""] = /^[+-]/.exec(amount) ?? [];
	return `${sign}${HIDDEN_AMOUNT}`;
};

const hideMoney: FormatMoney = (value, currency, options) =>
	hideText(formatMoney(value, currency, options));

export const SHOWN_MONEY = {
	isHidden: false,
	formatMoney,
	formatMoneyWithCode,
	/** An amount from a file, with each digit that the file has. */
	exactMoney: (amount: string) => amount,
};

export type Money = typeof SHOWN_MONEY;

export const HIDDEN_MONEY: Money = {
	isHidden: true,
	formatMoney: hideMoney,
	formatMoneyWithCode: (value, currency = DEFAULT_CURRENCY, options) =>
		`${hideMoney(value, currency, options)} ${currency}`,
	exactMoney: hideText,
};

export function currencySymbol(currency: string = DEFAULT_CURRENCY): string {
	const parts = safeFormatter(currency, {
		style: "currency",
		currencyDisplay: "narrowSymbol",
	}).formatToParts(0);
	return parts.find((part) => part.type === "currency")?.value ?? currency;
}

export function roundCents(value: number): number {
	return Math.round(value * 100) / 100;
}
