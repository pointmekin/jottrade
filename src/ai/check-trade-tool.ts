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
import { describeContract } from "@/lib/contract";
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

export const checkTradeSchema = z.object({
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
			"The currency of the price, for example USD. Needed only for a symbol that JotTrade does not know, such as a stock.",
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
			"The money of a price move of 1.00, for a size of 1. Needed for a symbol that JotTrade does not know and the trader did not save, except a stock. Ask the trader, and do not guess.",
		),
});
export type CheckTradeQuestion = z.infer<typeof checkTradeSchema>;

/** The forms hold decimals as text. `String` writes a small number as 1e-7, which they refuse. */
const decimalText = (value: number | undefined) =>
	value === undefined ? "" : new Decimal(value).toFixed();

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
		confirmedUnitQuoteCurrency: question.quoteCurrency,
		market: question.market,
		sizeUnit: question.sizeUnit,
		pointValue: decimalText(question.pointValue),
	});

const contractText = (size: number, currency: string, unit: QuantityUnit) =>
	`${size.toLocaleString("en-US")} ${currency} a point, in ${unit.toLowerCase()}`;

/** The check uses its own contract for a symbol that it knows, so another one must not pass in silence. */
function requireSameContract(question: CheckTradeQuestion) {
	const { symbol, quoteCurrency, quantityUnit, contractSize } =
		resolveInstrumentSpec(question.symbol);
	if (!quoteCurrency) return;
	const { sizeUnit, pointValue, quoteCurrency: currency } = question;
	const isSame =
		(sizeUnit ?? quantityUnit) === quantityUnit &&
		(pointValue ?? contractSize) === contractSize &&
		(currency?.toUpperCase() ?? quoteCurrency) === quoteCurrency;
	if (isSame) return;
	throw new ToolProblem(
		`JotTrade knows ${symbol}: ${contractText(contractSize, quoteCurrency, quantityUnit)}. Give the size in ${quantityUnit.toLowerCase()}, without \`sizeUnit\`, \`pointValue\` and \`quoteCurrency\`.`,
	);
}

/** "Log trade" shows that it counts 1 a point, and the trader can correct it. Here nobody would see it. */
function requirePointValue({ contract }: PlannedTradeCheck) {
	if (
		!contract?.confirmedUnitQuoteCurrency ||
		contract.pointValue ||
		contract.market === InstrumentKind.Stock
	)
		return;
	throw new ToolProblem(
		"JotTrade does not know the contract of this symbol. Ask the trader for the money of a price move of 1.00 for a size of 1, and give it as `pointValue` with the `sizeUnit`. For a stock, give `market` STOCK.",
	);
}

function contractFacts(symbol: string, { contract }: PlannedTradeCheck) {
	if (contract)
		return contract.confirmedUnitQuoteCurrency
			? describeContract(contract)
			: "Not known. Give the `quoteCurrency`.";
	const { contractSize, quoteCurrency, quantityUnit } =
		resolveInstrumentSpec(symbol);
	return contractText(contractSize, quoteCurrency ?? "", quantityUnit);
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
	requireSameContract(question);
	const answer = await check(connection.userId, account.id, question);
	requirePointValue(answer);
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
