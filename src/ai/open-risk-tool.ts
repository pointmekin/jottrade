import {
	accountFacts,
	chooseAccount,
	clockOfAccount,
	dayFacts,
	fewTrades,
	JOURNAL_TEXT,
	known,
	knownNumber,
	knownRounded,
	NOT_KNOWN,
} from "@/ai/answer";
import type { AiConnection } from "@/ai/connections";
import { loadOpenPositions, type OpenPosition } from "@/db/open-positions";
import { roundCents } from "@/lib/currency";
import { positionTrack } from "@/lib/position-track";
import { describeGap } from "@/lib/price-gap-text";
import { TRADE_SIDE_LABEL } from "@/lib/trade";
import { knownPrices } from "@/lib/trade-story";

/** An account seldom has more open trades. The totals count each one. */
const MOST_TRADES = 50;

function riskTotals(positions: OpenPosition[]) {
	const risks = positions.flatMap(({ risk }) => (risk === null ? [] : [risk]));
	const sum = roundCents(risks.reduce((total, risk) => total + risk, 0));
	const unknown = positions.length - risks.length;
	if (unknown === 0) return { total: sum };
	return {
		total: NOT_KNOWN,
		tradesWithoutKnownRisk: unknown,
		...(risks.length > 0 && { ofTradesWithKnownRisk: sum }),
	};
}

function positionFacts(position: OpenPosition, currency: string) {
	const { entry, stop, movedStop, target } = knownPrices(position);
	const gap = describeGap(position, position.symbol, currency);
	return {
		id: position.id,
		symbol: position.symbol,
		side: TRADE_SIDE_LABEL[position.side],
		openedAt: position.entryDate,
		size: `${position.quantity} ${position.unit}`,
		entryPrice: known(entry?.price ?? null),
		stopNow: (movedStop ?? stop)?.price ?? "No stop in the journal",
		target: target?.price ?? "No target in the journal",
		risk: known(position.risk),
		lastPrice: knownNumber(position.price),
		lastPriceAt: known(position.readAt),
		resultAtLastPrice: knownNumber(position.floatingResult),
		rAtLastPrice: knownRounded(
			positionTrack(position, position.price)?.r ?? null,
		),
		...(gap && { whyNotKnown: gap }),
	};
}

/** Every open trade of the account, as on Home. */
export async function getOpenRisk(
	connection: AiConnection,
	{ account: accountId }: { account?: number },
) {
	const account = await chooseAccount(connection, accountId);
	const positions = await loadOpenPositions(connection.userId, account.id);
	const notShown = positions.length - MOST_TRADES;
	return {
		...accountFacts(account),
		period: { name: "Now", ...dayFacts(clockOfAccount(account, connection)) },
		filters: "None",
		openTrades: positions.length,
		...fewTrades(positions.length),
		risk: {
			...riskTotals(positions),
			about:
				"What the open trades lose if each current stop is hit. A stop at a profit has a risk of 0.",
		},
		trades: positions
			.slice(0, MOST_TRADES)
			.map((position) => positionFacts(position, account.currency)),
		...(notShown > 0 && { tradesNotShown: notShown }),
		journalText: JOURNAL_TEXT,
	};
}
