import type { TicketPrice } from "@/db/position-prices";
import { exnessFloatingResult } from "@/lib/exness-result";
import type { OpenPosition } from "@/lib/exness-rows";
import { PriceGap, type PriceReading } from "@/lib/open-position";
import { BrokerError, wait } from "./broker-error";
import type { ExnessClient } from "./exness-client";

/** Prices are extra, so they cannot use much of the time that a sync has. */
const PRICE_BUDGET_MS = 30_000;
/** Exness allows four contract requests per second. */
const INSTRUMENT_GAP_MS = 250;

/** A price that JotTrade cannot read must not stop the sync. */
async function orUndefined<T>(request: Promise<T>): Promise<T | undefined> {
	try {
		return await request;
	} catch (error) {
		if (error instanceof BrokerError) return undefined;
		throw error;
	}
}

type Quote = Awaited<ReturnType<ExnessClient["lastQuote"]>>;
type Conditions = Awaited<ReturnType<ExnessClient["conditions"]>>;

function toReading(
	position: OpenPosition,
	currency: string,
	quote: Quote,
	conditions: Conditions | undefined,
): PriceReading {
	if (!quote)
		return {
			price: null,
			floatingResult: null,
			gap: PriceGap.NotReturned,
			readAt: new Date(),
		};
	const price = position.direction === "buy" ? quote.bid : quote.ask;
	const reading = { price: String(price), readAt: new Date(quote.time) };
	const { quote_currency: quoteCurrency, contract_size: contractSize } =
		conditions ?? {};
	if (quoteCurrency && quoteCurrency !== currency)
		return { ...reading, floatingResult: null, gap: PriceGap.OtherQuote };
	if (!quoteCurrency || !contractSize || !position.openPrice)
		return { ...reading, floatingResult: null, gap: PriceGap.NoResult };
	return {
		...reading,
		floatingResult: exnessFloatingResult({
			direction: position.direction,
			volume: position.volume,
			openPrice: position.openPrice,
			price,
			contractSize,
		}),
		gap: null,
	};
}

/** Exness has no price on a position, so this reads the newest candle of each instrument. */
export async function readExnessPrices(
	client: ExnessClient,
	positions: OpenPosition[],
	currency: string,
): Promise<TicketPrice[]> {
	const deadline = Date.now() + PRICE_BUDGET_MS;
	const prices: TicketPrice[] = [];
	for (const symbol of new Set(positions.map((item) => item.symbol))) {
		const isInTime = Date.now() < deadline;
		// One instrument at a time: Exness limits the requests of an account.
		// react-doctor-disable-next-line react-doctor/async-await-in-loop
		if (isInTime && prices.length > 0) await wait(INSTRUMENT_GAP_MS);
		const quote = isInTime
			? await orUndefined(client.lastQuote(symbol))
			: undefined;
		const conditions =
			quote &&
			(await orUndefined(client.conditions(symbol, { isExtra: true })));
		for (const position of positions.filter((item) => item.symbol === symbol))
			prices.push({
				ticket: position.positionId,
				...toReading(position, currency, quote, conditions),
			});
	}
	return prices;
}
