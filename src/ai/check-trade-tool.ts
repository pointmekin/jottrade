import Decimal from "decimal.js";
import { z } from "zod";
import {
	accountFacts,
	chooseAccount,
	clockOfAccount,
	dayFacts,
	JOURNAL_TEXT,
	known,
	knownRounded,
	ToolProblem,
} from "@/ai/answer";
import type { AiConnection } from "@/ai/connections";
import { accountShape } from "@/ai/question";
import { checkPlannedTrade, type PlannedTradeCheck } from "@/db/planned-trade";
import { describeContract, isKnownSymbol } from "@/lib/contract";
import {
	InstrumentKind,
	QuantityUnit,
	resolveInstrumentSpec,
} from "@/lib/instruments";
import { PlannedTradeError, plannedTradeSchema } from "@/lib/planned-trade";
import { RiskRuleKind } from "@/lib/risk-rule-evaluation";
import { RULE_LABEL } from "@/lib/risk-rule-format";
import { TRADE_SIDE_LABEL, TradeSide } from "@/lib/trade";
import { MARKETS } from "@/lib/trade-risk-schema";

const amount = z.number().positive();

/** Strict: without an error, a stop under a wrong name would look like a trade without a stop. */
export const checkTradeSchema = z.strictObject({
	...accountShape,
	symbol: z.string().trim().min(1).max(40).describe("For example XAUUSD."),
	side: z.enum(TradeSide),
	entryPrice: amount,
	size: amount.describe(
		"In the unit of the symbol, for example lots, shares or contracts. The answer names the unit.",
	),
	stop: amount
		.optional()
		.describe("The stop price. Leave it out when the trader gave none."),
	target: amount.optional().describe("The target price."),
	balance: amount
		.optional()
		.describe(
			"The account balance, for a limit in percent. Ask the trader, and do not guess.",
		),
	rateToAccountCurrency: amount
		.optional()
		.describe(
			"What one unit of the quote currency is in the account currency. Needed only when the account currency is not in the pair. Ask the trader, and do not guess.",
		),
	quoteCurrency: z
		.string()
		.regex(/^[A-Za-z]{3}$/)
		.optional()
		.describe(
			"The currency of the price, for example USD. Needed only for a symbol that JotTrade does not know, together with `market`.",
		),
	market: z
		.enum(MARKETS)
		.optional()
		.describe("Only for a symbol that JotTrade does not know."),
	sizeUnit: z
		.enum(QuantityUnit)
		.optional()
		.describe("Only for a symbol that JotTrade does not know."),
	pointValue: amount
		.optional()
		.describe(
			"The money of a price move of 1.00, for a size of 1. Needed for a symbol that JotTrade does not know, except a stock in shares. Leave it out when the trader saved the symbol. Ask the trader, and do not guess.",
		),
});
export type CheckTradeQuestion = z.infer<typeof checkTradeSchema>;

/** The forms hold decimals as text. `String` writes a small number as 1e-7, which they refuse. */
const decimalText = (value: number | undefined) =>
	value === undefined ? "" : new Decimal(value).toFixed();

function knownContractText(symbol: string) {
	const { contractSize, quoteCurrency, quantityUnit } =
		resolveInstrumentSpec(symbol);
	return `${contractSize.toLocaleString("en-US")} ${quoteCurrency} a point, in ${quantityUnit.toLowerCase()}`;
}

/** The check uses its own contract for a symbol that it knows, so another one must not pass in silence. */
function requireSameContract(question: CheckTradeQuestion) {
	const { symbol, quoteCurrency, quantityUnit, contractSize } =
		resolveInstrumentSpec(question.symbol);
	const { sizeUnit, pointValue, quoteCurrency: currency } = question;
	const isSame =
		(sizeUnit ?? quantityUnit) === quantityUnit &&
		(pointValue ?? contractSize) === contractSize &&
		(currency?.toUpperCase() ?? quoteCurrency) === quoteCurrency;
	if (isSame) return;
	throw new ToolProblem(
		`JotTrade knows ${symbol}: ${knownContractText(symbol)}. Give the size in ${quantityUnit.toLowerCase()}, without \`sizeUnit\`, \`pointValue\` and \`quoteCurrency\`.`,
	);
}

const WHOLE_CONTRACT =
	"A stock in shares needs `market` STOCK and `quoteCurrency`. Another contract needs `quoteCurrency`, `market`, `sizeUnit` and `pointValue`, the money of a price move of 1.00 for a size of 1. Ask the trader, and do not guess.";

const CONTRACT_FIELDS = [
	"quoteCurrency",
	"market",
	"sizeUnit",
	"pointValue",
] as const;

/**
 * The whole contract of the question, or nothing, and then the check uses the saved or built-in one.
 * "Log trade" shows a mix of both to the trader, who can correct it. Here nobody would see it.
 */
function contractOf(question: CheckTradeQuestion) {
	if (isKnownSymbol(question.symbol)) {
		requireSameContract(question);
		return {};
	}
	if (CONTRACT_FIELDS.every((name) => question[name] === undefined)) return {};
	const { market } = question;
	const isStock = market === InstrumentKind.Stock;
	const sizeUnit =
		question.sizeUnit ?? (isStock ? QuantityUnit.Shares : undefined);
	const isShare = isStock && sizeUnit === QuantityUnit.Shares;
	const pointValue = question.pointValue ?? (isShare ? 1 : undefined);
	if (!question.quoteCurrency || !market || !sizeUnit || !pointValue)
		throw new ToolProblem(
			`Give the whole contract of this symbol, or nothing of it when the trader saved it in JotTrade or it is a well-known future. ${WHOLE_CONTRACT}`,
		);
	return {
		market,
		sizeUnit,
		pointValue: decimalText(pointValue),
		confirmedUnitQuoteCurrency: question.quoteCurrency,
	};
}

const planOfQuestion = (question: CheckTradeQuestion) =>
	plannedTradeSchema.parse({
		symbol: question.symbol,
		side: question.side,
		entryPrice: decimalText(question.entryPrice),
		quantity: decimalText(question.size),
		initialStopPrice: decimalText(question.stop),
		targetPrice: decimalText(question.target),
		balanceAccount: decimalText(question.balance),
		entryQuoteToAccountRate: decimalText(question.rateToAccountCurrency),
		...contractOf(question),
	});

function contractFacts(symbol: string, { contract }: PlannedTradeCheck) {
	if (contract)
		return contract.confirmedUnitQuoteCurrency
			? describeContract(contract)
			: `Not known. ${WHOLE_CONTRACT}`;
	return knownContractText(symbol);
}

type Rule = NonNullable<PlannedTradeCheck["rules"]>[number];

/** The numbers of the wait are not a value and its limit. */
const numbersOf = ({ kind, limit, actual, until, together }: Rule) =>
	kind === RiskRuleKind.Cooldown
		? { waitMinutes: limit, afterLosses: actual, waitUntil: until }
		: {
				value: actual,
				valueWithOpenTrades: together?.actual ?? null,
				limit,
			};

const withoutNulls = (facts: object) =>
	Object.fromEntries(
		Object.entries(facts).filter(([, value]) => value !== null),
	);

const ruleFacts = (rule: Rule) => ({
	rule: RULE_LABEL[rule.kind],
	result: rule.status,
	...withoutNulls({
		says: rule.sentence,
		...numbersOf(rule),
		reason: rule.reason,
	}),
});

function planFacts(
	{ size, stop, target, ...question }: CheckTradeQuestion,
	answer: PlannedTradeCheck,
) {
	const { plan, unit } = answer;
	return {
		symbol: question.symbol.toUpperCase(),
		side: TRADE_SIDE_LABEL[question.side],
		size: `${decimalText(size)} ${unit}`,
		contract: contractFacts(question.symbol, answer),
		entryPrice: question.entryPrice,
		stop: stop ?? "No stop in the plan",
		target: target ?? "No target in the plan",
		risk: known(plan.risk),
		...(plan.riskReason && { whyRiskNotKnown: plan.riskReason }),
		riskPercentOfBalance: known(plan.riskPercent),
		...(plan.riskPercent === null && {
			whyPercentNotKnown: plan.riskReason ?? "No balance in the plan",
		}),
		rewardToRisk: knownRounded(plan.rewardRisk),
		...(plan.rewardRisk === null && {
			whyRewardNotKnown:
				"It needs a stop, and a target on the profit side of the entry",
		}),
	};
}

function togetherFacts({ together, plan }: PlannedTradeCheck) {
	return {
		openTrades: together.trades.map((trade) => ({
			id: trade.id,
			symbol: trade.symbol,
			side: TRADE_SIDE_LABEL[trade.side],
			openedAt: trade.entryDate,
			size: `${trade.quantity} ${trade.unit}`,
			risk: knownRounded(trade.risk),
		})),
		riskWithThePlan: known(together.risk),
		...(together.risk === null && {
			whyNotKnown:
				plan.riskReason ??
				"The risk of an open trade in this symbol is unknown",
		}),
		about:
			"The open trades of this symbol, on both sides, with the current stop of each one.",
	};
}

function sizeFacts({ suggestedSize, unit }: PlannedTradeCheck) {
	if (!suggestedSize) return "The trader set no loss limit.";
	return "size" in suggestedSize
		? `${suggestedSize.size} ${unit}`
		: suggestedSize.reason;
}

async function check(
	userId: string,
	accountId: number,
	question: CheckTradeQuestion,
) {
	try {
		return await checkPlannedTrade(userId, accountId, planOfQuestion(question));
	} catch (error) {
		if (error instanceof PlannedTradeError)
			throw new ToolProblem(error.message);
		throw error;
	}
}

/** The check of "Log trade" for a trade that is not saved. */
export async function checkTrade(
	connection: AiConnection,
	question: CheckTradeQuestion,
) {
	const account = await chooseAccount(connection, question.account);
	const answer = await check(connection.userId, account.id, question);
	return {
		...accountFacts(account),
		checkedAt: answer.checkedAt,
		period: { name: "Now", ...dayFacts(clockOfAccount(account, connection)) },
		plan: planFacts(question, answer),
		rules: answer.rules?.map(ruleFacts) ?? answer.noRules,
		withOpenTrades: togetherFacts(answer),
		largestSizeInsideLossLimits: sizeFacts(answer),
		about: `The entry is at the time of the check. The limits for one trade also count the open trades of this symbol. Nothing was saved. ${answer.disclaimer}`,
		journalText: JOURNAL_TEXT,
	};
}
