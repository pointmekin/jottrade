import { z } from "zod";
import { roundCents } from "./currency";
import { toDateTimeLocalValue } from "./date";
import { hasPropLimits } from "./prop-limits";

export const PropEntryKind = {
	ChallengeFee: "CHALLENGE_FEE",
	Reset: "RESET",
	OtherFee: "OTHER_FEE",
	Refund: "REFUND",
	Payout: "PAYOUT",
} as const;

export type PropEntryKind = (typeof PropEntryKind)[keyof typeof PropEntryKind];

export const PROP_ENTRY_LABEL: Record<PropEntryKind, string> = {
	[PropEntryKind.ChallengeFee]: "Challenge fee",
	[PropEntryKind.Reset]: "Reset",
	[PropEntryKind.OtherFee]: "Other fee",
	[PropEntryKind.Refund]: "Refund",
	[PropEntryKind.Payout]: "Payout",
};

/** In the address of Settings, Accounts, next to the values of `AccountEntriesView`. */
export const PROP_ENTRIES_VIEW = "prop";

export type PropEntryRecord = {
	id: number;
	portfolioId: number;
	kind: PropEntryKind;
	/** A date with no time, as the trader typed it. */
	occurredOn: string;
	/** Always above zero. The kind says who got it. */
	amount: number;
	currency: string;
	note: string | null;
};

/** The sample account holds only invented trades, so it has no real money to list. */
export const isPropAccount = (
	account: Parameters<typeof hasPropLimits>[0] & { isSample: boolean },
) => !account.isSample && hasPropLimits(account);

const MAX_AMOUNT = 1_000_000_000;
const FIRST_DAY = "2000-01-01";

/** The date on the clock of this device. */
export const deviceToday = () => toDateTimeLocalValue(new Date()).slice(0, 10);

/** `today` is the last day that an entry can have: a payout that did not arrive is not money. */
export const propEntrySchema = (today: () => string) =>
	z.object({
		kind: z.enum(PropEntryKind),
		amount: z
			.number({ error: "Enter an amount above zero." })
			.positive("Enter an amount above zero.")
			.max(MAX_AMOUNT, "Enter a smaller amount.")
			.refine((value) => roundCents(value) === value, {
				error: "Enter an amount with two decimals at most.",
			}),
		currency: z
			.string()
			.trim()
			.toUpperCase()
			.regex(/^[A-Z]{3}$/, "Choose a currency."),
		occurredOn: z.iso
			.date({ error: "Choose the day on which the money moved." })
			.refine((day) => day >= FIRST_DAY, { error: "Choose a day after 1999." })
			.refine((day) => day <= today(), {
				error: "Choose today or an earlier day.",
			}),
		note: z.string().trim().max(280).optional(),
	});

export type PropEntryInput = z.infer<ReturnType<typeof propEntrySchema>>;

export const isReceived = (kind: PropEntryKind) =>
	kind === PropEntryKind.Refund || kind === PropEntryKind.Payout;

export type PropTotals = {
	currency: string;
	paid: number;
	received: number;
	net: number;
	/** The net as a share of what was paid. Null when nothing was paid. */
	returnOnPaid: number | null;
};

/** One total for each currency, because two currencies are never added. */
export function propTotals(
	entries: Pick<PropEntryRecord, "kind" | "amount" | "currency">[],
): PropTotals[] {
	const sums = new Map<string, { paid: number; received: number }>();
	for (const { kind, amount, currency } of entries) {
		const sum = sums.get(currency) ?? { paid: 0, received: 0 };
		sum[isReceived(kind) ? "received" : "paid"] += amount;
		sums.set(currency, sum);
	}
	return [...sums]
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([currency, sum]) => {
			const paid = roundCents(sum.paid);
			const received = roundCents(sum.received);
			const net = roundCents(received - paid);
			return {
				currency,
				paid,
				received,
				net,
				returnOnPaid: paid > 0 ? net / paid : null,
			};
		});
}

const RETURN = new Intl.NumberFormat("en-US", {
	style: "percent",
	minimumFractionDigits: 1,
	maximumFractionDigits: 1,
	signDisplay: "exceptZero",
});

export const returnText = (value: number | null) =>
	value === null ? "Not available" : RETURN.format(value);

const DAY = new Intl.DateTimeFormat("en-US", {
	timeZone: "UTC",
	month: "short",
	day: "numeric",
});

/** "Dec 13", or "Dec 13, 2025" when it is not this year. */
export function entryDayText(day: string, today: string) {
	const text = DAY.format(new Date(`${day}T00:00:00Z`));
	const year = day.slice(0, 4);
	return year === today.slice(0, 4) ? text : `${text}, ${year}`;
}
