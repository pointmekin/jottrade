import { format, isSameDay, isSameYear } from "date-fns";
import { type Trade, TradeStatus } from "./trade";

const dayText = (date: Date) =>
	format(
		date,
		isSameYear(date, new Date()) ? "EEE MMM d, HH:mm" : "EEE MMM d yyyy, HH:mm",
	);

/** "Tue Dec 22, 15:18 to 17:30", in the time zone of the browser. */
export function tradeTimeText(
	trade: Pick<Trade, "status" | "entryDate" | "exitDate">,
) {
	const entry = new Date(trade.entryDate);
	const start = dayText(entry);
	if (trade.status === TradeStatus.Pending) return `Pending since ${start}`;
	if (trade.status === TradeStatus.Open) return `Open since ${start}`;
	if (!trade.exitDate) return start;
	const exit = new Date(trade.exitDate);
	return `${start} to ${isSameDay(entry, exit) ? format(exit, "HH:mm") : dayText(exit)}`;
}

/** The axis of one trade: the time alone when everything is on one day. */
export function axisTimeText(date: Date, isOneDay: boolean) {
	return format(date, isOneDay ? "HH:mm" : "MMM d, HH:mm");
}
