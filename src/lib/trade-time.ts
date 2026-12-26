import { toDayKey, wallClock } from "./date";
import { type Trade, TradeStatus } from "./trade";

/** "Tue Dec 22, 15:18" */
export function dayText(date: Date, timeZone: string) {
	const { weekday, month, day, year, time } = wallClock(date, timeZone);
	const isThisYear = year === wallClock(new Date(), timeZone).year;
	const dayAndYear = isThisYear ? day : `${day} ${year}`;
	return `${weekday} ${month} ${dayAndYear}, ${time}`;
}

export const isSameDate = (a: Date, b: Date, timeZone: string) =>
	toDayKey(a, timeZone) === toDayKey(b, timeZone);

/**
 * "Tue Dec 22, 15:18 to 17:30". A date next to a time is the date on the
 * calendar, also when the trade counts on another trading day.
 */
export function tradeTimeText(
	trade: Pick<Trade, "status" | "entryDate" | "exitDate">,
	timeZone: string,
) {
	const entry = new Date(trade.entryDate);
	const start = dayText(entry, timeZone);
	if (trade.status === TradeStatus.Pending) return `Pending since ${start}`;
	if (trade.status === TradeStatus.Open) return `Open since ${start}`;
	if (!trade.exitDate) return start;
	const exit = new Date(trade.exitDate);
	return `${start} to ${isSameDate(entry, exit, timeZone) ? wallClock(exit, timeZone).time : dayText(exit, timeZone)}`;
}

/** The axis of one trade: the time alone when everything is on one day. */
export function axisTimeText(date: Date, isOneDay: boolean, timeZone: string) {
	const { month, day, time } = wallClock(date, timeZone);
	return isOneDay ? time : `${month} ${day}, ${time}`;
}
