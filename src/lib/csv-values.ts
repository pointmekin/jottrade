import { DateOrder, DecimalSign } from "./csv-format";
import { zoneOffsetMs } from "./date";
import { importDecimal } from "./import-values";

const MONTHS =
	"january february march april may june july august september october november december".split(
		" ",
	);
const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const BLANK = new Set(["", "-", "--", "—", "–", "n/a", "na", "null", "none"]);

export const isBlank = (text: string | undefined) =>
	BLANK.has((text ?? "").trim().toLowerCase());

/** A date as the file writes it. `first` and `second` are the day and the month in an unknown order. */
type DateText = { year: number; rest: string } & (
	| { month: number; day: number }
	| { first: number; second: number }
);
type Clock = {
	hours: number;
	minutes: number;
	ms: number;
	/** Null when the text has no time zone of its own. */
	offsetMinutes: number | null;
};

const fullYear = (text: string) =>
	text.length === 2 ? 2000 + Number(text) : Number(text);

function monthOf(name: string) {
	const text = name.toLowerCase();
	return text.length < 3
		? 0
		: MONTHS.findIndex((month) => month.startsWith(text.slice(0, 3))) + 1;
}

const YEAR_FIRST = /^(\d{4})([./-])(\d{1,2})\2(\d{1,2})(?!\d)/;
const COMPACT = /^(\d{4})(\d{2})(\d{2})(?!\d)/;
const YEAR_LAST = /^(\d{1,2})([./-])(\d{1,2})\2(\d{4}|\d{2})(?!\d)/;
const DAY_NAME_YEAR =
	/^(\d{1,2})[ .-]([a-z]{3,9})[ .,-]{1,2}(\d{4}|\d{2})(?!\d)/i;
const NAME_DAY_YEAR = /^([a-z]{3,9})\.? (\d{1,2}),? (\d{4})(?!\d)/i;

export function readDateText(value: string): DateText | null {
	const text = value.trim();
	const after = (match: RegExpExecArray) => text.slice(match[0].length);
	const yearFirst = YEAR_FIRST.exec(text);
	if (yearFirst)
		return {
			year: Number(yearFirst[1]),
			month: Number(yearFirst[3]),
			day: Number(yearFirst[4]),
			rest: after(yearFirst),
		};
	const compact = COMPACT.exec(text);
	if (compact)
		return {
			year: Number(compact[1]),
			month: Number(compact[2]),
			day: Number(compact[3]),
			rest: after(compact),
		};
	const yearLast = YEAR_LAST.exec(text);
	if (yearLast)
		return {
			first: Number(yearLast[1]),
			second: Number(yearLast[3]),
			year: fullYear(yearLast[4]),
			rest: after(yearLast),
		};
	const dayFirst = DAY_NAME_YEAR.exec(text);
	if (dayFirst)
		return {
			day: Number(dayFirst[1]),
			month: monthOf(dayFirst[2]),
			year: fullYear(dayFirst[3]),
			rest: after(dayFirst),
		};
	const nameFirst = NAME_DAY_YEAR.exec(text);
	if (nameFirst)
		return {
			month: monthOf(nameFirst[1]),
			day: Number(nameFirst[2]),
			year: Number(nameFirst[3]),
			rest: after(nameFirst),
		};
	return null;
}

const TIME = /^(\d{1,2}):(\d{2})(?::(\d{2})(?:[.,](\d{1,9}))?)?(.*)$/;
const ZONE = /^(?:z|utc|gmt)?([+-]\d{1,2})?:?(\d{2})?$/;

function readOffset(text: string): number | null | undefined {
	if (!text) return null;
	const zone = ZONE.exec(text);
	if (!zone || (!zone[1] && zone[2])) return undefined;
	const hours = Number(zone[1] ?? 0);
	const sign = zone[1]?.startsWith("-") ? -1 : 1;
	return hours * 60 + sign * Number(zone[2] ?? 0);
}

/** Null when the text is not a time. */
export function readClock(value: string): Clock | null {
	const match = TIME.exec(value.trim().replace(/^[T,;\s]+/, ""));
	if (!match) return null;
	let suffix = match[5].toLowerCase().replaceAll(/\s/g, "");
	let hours = Number(match[1]);
	const half = /^[ap]m/.exec(suffix)?.[0];
	if (half) {
		if (hours < 1 || hours > 12) return null;
		hours = (hours % 12) + (half === "pm" ? 12 : 0);
		suffix = suffix.slice(2);
	}
	const minutes = Number(match[2]);
	const seconds = Number(match[3] ?? 0);
	const offsetMinutes = readOffset(suffix);
	if (hours > 23 || minutes > 59 || seconds > 59 || offsetMinutes === undefined)
		return null;
	const fraction = Number((match[4] ?? "").padEnd(3, "0").slice(0, 3));
	return { hours, minutes, ms: seconds * 1000 + fraction, offsetMinutes };
}

function dayAndMonth(date: DateText, order: DateOrder | null) {
	if ("month" in date) return date;
	if (order === null) return null;
	return order === DateOrder.DayFirst
		? { day: date.first, month: date.second }
		: { day: date.second, month: date.first };
}

/** Every instant at which the clock of a zone shows a wall time: none, one or two. */
export function instantsOf(wallTime: number, timeZone: string): number[] {
	const instants = [-DAY_MS, DAY_MS].map(
		(near) => wallTime - zoneOffsetMs(new Date(wallTime + near), timeZone),
	);
	return [...new Set(instants)]
		.filter((at) => at + zoneOffsetMs(new Date(at), timeZone) === wallTime)
		.sort((a, b) => a - b);
}

export type FileTime = {
	/** The instant, and a later one when the clock showed this time twice. */
	instants: string[];
	/** The clock skipped this time. */
	isSkipped: boolean;
};

/** Null when the text is not a date and a time in this order. A date alone is the start of that day. */
export function readFileTime(
	dateValue: string,
	timeValue: string,
	order: DateOrder | null,
	timeZone: string | null,
): FileTime | null {
	const date = readDateText(dateValue);
	const parts = date && dayAndMonth(date, order);
	if (!date || !parts) return null;
	const clockText = isBlank(timeValue) ? date.rest : timeValue;
	const clock = readClock(clockText.trim() || "00:00");
	const day = new Date(Date.UTC(date.year, parts.month - 1, parts.day));
	const isRealDay =
		day.getUTCMonth() === parts.month - 1 &&
		day.getUTCDate() === parts.day &&
		date.year >= 1970;
	if (!clock || !isRealDay) return null;
	const wallTime =
		day.getTime() + (clock.hours * 60 + clock.minutes) * MINUTE_MS + clock.ms;
	if (clock.offsetMinutes !== null)
		return {
			instants: [
				new Date(wallTime - clock.offsetMinutes * MINUTE_MS).toISOString(),
			],
			isSkipped: false,
		};
	if (!timeZone) return null;
	const instants = instantsOf(wallTime, timeZone);
	return {
		instants: instants.map((at) => new Date(at).toISOString()),
		isSkipped: !instants.length,
	};
}

/** Which order one date proves. Null when both orders give a date, or the text has a clear order. */
export function provenOrder(value: string): DateOrder | null {
	const date = readDateText(value);
	if (!date || !("first" in date)) return null;
	if (date.first > 12 && date.second <= 12) return DateOrder.DayFirst;
	if (date.second > 12 && date.first <= 12) return DateOrder.MonthFirst;
	return null;
}

export const hasUnclearOrder = (value: string) => {
	const date = readDateText(value);
	return date !== null && "first" in date;
};

type AmountText = {
	digits: string;
	isNegative: boolean;
	/** "USD" in "5.00 USD". */
	code: string | null;
};

/** The digits of an amount apart from its sign and its currency. */
export function readAmountText(value: string): AmountText | null {
	let text = value.trim().replaceAll("−", "-");
	const code = /^[A-Z]{3}(?=[ \d.+-])|(?<=[ \d.])[A-Z]{3,4}$/.exec(text)?.[0];
	if (code) text = text.replace(code, "");
	text = text.replaceAll(/[\s'’$€£¥฿]/g, "");
	const isInBrackets = text.startsWith("(") && text.endsWith(")");
	if (isInBrackets) text = text.slice(1, -1);
	const isMinus = text.startsWith("-") || text.endsWith("-");
	const digits = text.replace(/^[+-]/, "").replace(/-$/, "");
	if (!/^[\d.,]+$/.test(digits) || !/\d/.test(digits)) return null;
	return { digits, isNegative: isInBrackets || isMinus, code: code ?? null };
}

/** Which decimal sign one number proves. "either" is a number such as 1,085. */
export function provenDecimal(digits: string): DecimalSign | "either" | null {
	const point = digits.lastIndexOf(".");
	const comma = digits.lastIndexOf(",");
	if (point < 0 && comma < 0) return null;
	const last = point > comma ? DecimalSign.Point : DecimalSign.Comma;
	const other =
		last === DecimalSign.Point ? DecimalSign.Comma : DecimalSign.Point;
	if (point >= 0 && comma >= 0) return last;
	const [whole, ...groups] = digits.split(point >= 0 ? "." : ",");
	if (groups.length > 1) return other;
	const isGroup =
		groups[0].length === 3 && whole.length <= 3 && !/^0?$/.test(whole);
	return isGroup ? "either" : last;
}

/** The number as JotTrade stores it, for example "-1085.5". Null when the text is not a number. */
export function readAmount(value: string, sign: DecimalSign): string | null {
	const amount = readAmountText(value);
	if (!amount) return null;
	const [decimal, group] = sign === DecimalSign.Point ? [".", ","] : [",", "."];
	const [whole, fraction, ...more] = amount.digits.split(decimal);
	if (more.length || fraction?.includes(group)) return null;
	const groups = whole.split(group);
	const isGrouped =
		groups.length === 1 ||
		(groups[0].length <= 3 &&
			groups[0].length > 0 &&
			groups.slice(1).every(({ length }) => length === 3));
	if (!isGrouped) return null;
	const minus = amount.isNegative ? "-" : "";
	const digits = [groups.join("") || "0", ...(fraction ? [fraction] : [])];
	const number = importDecimal(minus + digits.join("."));
	return number === "-0" ? "0" : number;
}
