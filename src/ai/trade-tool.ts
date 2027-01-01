import { and, eq } from "drizzle-orm";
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
	ToolProblem,
} from "@/ai/answer";
import type { AiConnection, ChosenAccount } from "@/ai/connections";
import { db } from "@/db";
import { loadComplianceHistory } from "@/db/risk-rule-compliance";
import { strategies } from "@/db/schema";
import { loadTrade, loadTradeFills } from "@/db/trades";
import { formatMoney } from "@/lib/currency";
import { AddOutcome } from "@/lib/losing-add";
import { PLAN_ADHERENCE_LABEL, PlanAdherence } from "@/lib/playbook-check";
import {
	ExecutionKind,
	isSimpleImport,
	type PositionStep,
	positionErrorMessage,
} from "@/lib/position";
import type { RuleCheck, StoredRuleCheck } from "@/lib/risk-rule-evaluation";
import { evaluateTradeNow } from "@/lib/risk-rule-trade-check";
import { RULES_DISCLAIMER } from "@/lib/risk-rules";
import { RULE_KEPT_TEXT, ruleLineOf, setOutcomes } from "@/lib/rule-check-text";
import {
	confidenceLabel,
	mistakeLabel,
	mistakesOf,
	TRADE_SIDE_LABEL,
	TRADE_STATUS_LABEL,
	TradeStatus,
} from "@/lib/trade";
import { calculateRealizedR } from "@/lib/trade-risk";
import { knownPrices } from "@/lib/trade-story";
import { unitOfTrade } from "@/lib/trade-update";

/** A position can have thousands of fills. */
const MOST_FILLS = 100;

const NOTES_OFF = "Off. The trader did not turn on notes for this connection.";

type StoredTrade = NonNullable<Awaited<ReturnType<typeof loadTrade>>>;

const ADD_TEXT = {
	[AddOutcome.Added]: "Yes",
	[AddOutcome.NotAdded]: "No",
	[AddOutcome.Unknown]: NOT_KNOWN,
};

/** The one exit of a simple import only repeats the trade, and the broker result can differ from the replay. */
const fillFacts = (step: PositionStep, hasResult: boolean) => ({
	kind: step.fill.kind === ExecutionKind.Entry ? "Entry" : "Exit",
	at: step.fill.executedAt,
	price: Number(step.fill.price),
	size: Number(step.fill.quantity),
	fee: Number(step.fill.fees || 0),
	...(step.fill.kind === ExecutionKind.Exit &&
		hasResult && { result: knownRounded(step.realizedPnl) }),
	sizeOpenAfter: step.remainingQty,
});

async function readFills(userId: string, trade: StoredTrade) {
	try {
		const { replay } = await loadTradeFills(userId, trade.id);
		if (!replay.ok)
			return { fills: NOT_KNOWN, reason: positionErrorMessage(replay) };
		if (replay.steps.length === 0)
			return {
				fills: NOT_KNOWN,
				reason: "The journal has no entry price or no size.",
			};
		const left = replay.steps.length - MOST_FILLS;
		return {
			fills: replay.steps
				.slice(0, MOST_FILLS)
				.map((step) => fillFacts(step, !isSimpleImport(trade))),
			...(left > 0 && { fillsNotShown: left }),
		};
	} catch (error) {
		// The page also shows the trade when its fills do not load.
		console.error("The fills for an AI tool failed.", error);
		return { fills: NOT_KNOWN, reason: "The fills could not be read." };
	}
}

function outcomeFacts(check: RuleCheck, currency: string) {
	const outcomes = setOutcomes(check.outcomes);
	if (!check.version || outcomes.length === 0)
		return "The trader had no rules at the entry.";
	return outcomes.map((outcome) => ({
		rule: ruleLineOf(outcome, currency, check.timezone ?? "UTC", formatMoney),
		result: RULE_KEPT_TEXT[outcome.outcome],
	}));
}

function savedCheck(check: StoredRuleCheck | null, currency: string) {
	if (!check)
		return "Not checked. The trade was imported, or logged before the trader set rules.";
	if (check.reason) return { result: NOT_KNOWN, reason: check.reason };
	return outcomeFacts(check, currency);
}

async function ruleFacts(userId: string, trade: StoredTrade, currency: string) {
	const history = await loadComplianceHistory(userId, trade.portfolioId);
	const now = history && evaluateTradeNow(history, trade.id);
	return {
		savedAtEntry: savedCheck(
			trade.ruleCheck,
			trade.initialRiskSnapshot?.accountCurrency ?? currency,
		),
		checkedAgainNow: now ? outcomeFacts(now, currency) : "No rules to check.",
		about: `The risk check reads this trade alone, without the other open trades. ${RULES_DISCLAIMER}`,
	};
}

async function strategyName(userId: string, id: number | null) {
	if (id === null) return "No strategy";
	const [strategy] = await db
		.select({ name: strategies.name })
		.from(strategies)
		.where(and(eq(strategies.id, id), eq(strategies.userId, userId)));
	return known(strategy?.name ?? null);
}

/** As the Trades filter: a check for another strategy does not count. */
function planText({ playbookCheck, setupId }: StoredTrade) {
	const isCurrent =
		playbookCheck !== null && playbookCheck.strategyId === setupId;
	return PLAN_ADHERENCE_LABEL[
		isCurrent ? playbookCheck.result : PlanAdherence.Unchecked
	];
}

function planFacts(trade: StoredTrade) {
	const { stop, movedStop, target } = knownPrices(trade);
	return {
		stop: stop?.price ?? "No stop in the journal",
		...(movedStop && { movedStop: movedStop.price }),
		target: target?.price ?? "No target in the journal",
		risk: knownNumber(trade.initialRiskAmount),
		riskCurrency: known(trade.initialRiskSnapshot?.accountCurrency ?? null),
		riskPercentOfBalance: knownNumber(trade.initialRiskPercent),
	};
}

function resultFacts(trade: StoredTrade, { currency }: ChosenAccount) {
	if (trade.status !== TradeStatus.Closed) return {};
	const { percent, balanceAtEntry } = trade.accountReturn;
	return {
		closedAt: known(trade.exitDate),
		exitPrice: knownNumber(trade.exitPrice),
		result: knownNumber(trade.netPnl),
		r: knownRounded(calculateRealizedR(trade, currency)),
		percentOfBalance: knownRounded(trade.netPnl === null ? null : percent),
		// Zero is what the journal gives when it has no deposit and no earlier result.
		balanceAtEntry: known(balanceAtEntry || null),
	};
}

const journalFacts = (trade: StoredTrade) => ({
	tags: trade.tags.map(({ name }) => name),
	mistakes: mistakesOf(trade.mistake).map(mistakeLabel),
	confidence: trade.confidence
		? confidenceLabel(trade.confidence)
		: "Not recorded",
	executionRatingOf10: trade.executionRating ?? "Not rated",
	followedPlan: planText(trade),
	addedToLosingTrade: known(
		trade.losingAdd && ADD_TEXT[trade.losingAdd.outcome],
	),
});

const noteFacts = ({ notes, ruleCheck }: StoredTrade) => ({
	note: notes || "No note",
	...(ruleCheck?.note && { whyTakenAgainstRules: ruleCheck.note }),
});

/** One trade as on its page. A trade of another account looks like one that does not exist. */
export async function getTrade(
	connection: AiConnection,
	{ account: accountId, trade: id }: { account?: number; trade: number },
) {
	const { userId } = connection;
	const account = await chooseAccount(connection, accountId);
	const trade = await loadTrade(userId, { portfolioId: account.id, id });
	if (!trade)
		throw new ToolProblem(
			"This account has no such trade. `search_trades` gives the id of each trade.",
		);
	const [strategy, fills, rules] = await Promise.all([
		strategyName(userId, trade.setupId),
		readFills(userId, trade),
		ruleFacts(userId, trade, account.currency),
	]);
	return {
		...accountFacts(account),
		period: {
			name: "One trade",
			...dayFacts(clockOfAccount(account, connection)),
		},
		filters: "None",
		trades: 1,
		...fewTrades(1),
		trade: {
			id: trade.id,
			symbol: trade.symbol,
			side: TRADE_SIDE_LABEL[trade.side],
			status: known(trade.status && TRADE_STATUS_LABEL[trade.status]),
			openedAt: trade.entryDate,
			size: knownNumber(trade.quantity),
			unit: unitOfTrade(trade),
			entryPrice: knownNumber(trade.entryPrice),
			...resultFacts(trade, account),
			fees: knownNumber(trade.fees),
			strategy,
			...journalFacts(trade),
			plan: planFacts(trade),
		},
		...fills,
		rules,
		notes: connection.readsNotes ? noteFacts(trade) : NOTES_OFF,
		journalText: JOURNAL_TEXT,
	};
}
