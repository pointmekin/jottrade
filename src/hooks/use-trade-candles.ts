import { useQuery } from "@tanstack/react-query";
import { QueryKey } from "@/lib/query-keys";
import { TradeStatus } from "@/lib/trade";
import { type CandleAnswer, CandleStatus } from "@/lib/trade-candles";
import { getTradeCandles } from "@/server/candleActions";

const MAX_ASKS = 12;
const ASK_AGAIN_MS = 800;

/** Charts take turns at the source. The trade id keeps the charts of one page from asking together. */
const nextTurn = (tradeId: number) =>
	new Promise((resolve) =>
		setTimeout(resolve, ASK_AGAIN_MS * (1 + (tradeId % 10) / 10)),
	);

async function askForCandles(
	tradeId: number,
	signal: AbortSignal,
): Promise<CandleAnswer> {
	for (let ask = 0; ask < MAX_ASKS && !signal.aborted; ask++) {
		// Each question waits for the turn of this chart.
		// react-doctor-disable-next-line react-doctor/async-await-in-loop
		const answer = await getTradeCandles({ data: { tradeId } });
		if (answer.status !== CandleStatus.Waiting) return answer;
		// react-doctor-disable-next-line react-doctor/async-await-in-loop
		await nextTurn(tradeId);
	}
	return { status: CandleStatus.Failed };
}

type CandleTrade = {
	id: number;
	status: TradeStatus | null;
	brokerSource?: string | null;
};

/** A trade that no broker recorded has no candles, so nobody asks for them. */
export const canHaveCandles = (trade: CandleTrade) =>
	Boolean(trade.brokerSource) && trade.status !== TradeStatus.Pending;

/** The candles around a trade. The page never waits for them. */
export function useTradeCandles(trade: CandleTrade, enabled = true) {
	return useQuery({
		queryKey: [QueryKey.TradeCandles, trade.id],
		queryFn: ({ signal }) => askForCandles(trade.id, signal),
		enabled: enabled && canHaveCandles(trade),
		// The source gets one request. A second one is the choice of the trader.
		retry: false,
	});
}
