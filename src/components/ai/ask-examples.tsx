import type { ReactNode } from "react";
import { signed } from "@/components/landing/values";
import { formatMoney } from "@/lib/currency";
import { SAMPLE_TRADES, SampleStrategy, sumOf } from "@/lib/landing-sample";
import { Prompt } from "./copy-block";
import { BarRows, Drawing } from "./picture-parts";
import { BAR_ROW, type Bar, BarTone } from "./picture-values";

const WIDTH = 360;
const LIMIT = 100;
const RISK = 200;

/** The risk of a planned trade next to the limit of the trader. */
const RiskPicture = () => {
	const limitAt = (WIDTH * LIMIT) / RISK;
	return (
		<Drawing
			label={`The trade risks ${formatMoney(RISK)}. The limit is ${formatMoney(LIMIT)}.`}
			width={WIDTH}
			height={92}
		>
			<text
				x={limitAt - 8}
				y={14}
				textAnchor="end"
				className="fill-muted-foreground text-[15px]"
			>
				Your limit, {formatMoney(LIMIT)}
			</text>
			<rect y={30} width={limitAt} height={22} className="fill-foreground" />
			<rect
				x={limitAt}
				y={30}
				width={WIDTH - limitAt}
				height={22}
				className="fill-warning"
			/>
			<line
				x1={limitAt}
				x2={limitAt}
				y1={2}
				y2={58}
				strokeWidth={2}
				className="stroke-foreground"
			/>
			<text
				x={WIDTH}
				y={78}
				textAnchor="end"
				className="fill-foreground text-[15px]"
			>
				This trade, {formatMoney(RISK)}
			</text>
		</Drawing>
	);
};

const OPEN = [
	{ name: "XAUUSD Long", risk: 96 },
	{ name: "EURUSD Short", risk: 62.5 },
];
const OPEN_BARS: Bar[] = [
	...OPEN.map(({ name, risk }) => ({
		name,
		shows: formatMoney(risk),
		share: risk / OPEN[0].risk,
		tone: BarTone.Neutral,
	})),
	{ name: "USTEC Long", shows: "No stop", tone: BarTone.Neutral },
];
const OPEN_RISK = formatMoney(OPEN.reduce((sum, { risk }) => sum + risk, 0));

const strategies = Object.values(SampleStrategy)
	.map((name) => ({
		name,
		total: sumOf(SAMPLE_TRADES.filter(({ strategy }) => strategy === name)),
	}))
	.sort((a, b) => b.total - a.total);
const largest = Math.max(...strategies.map(({ total }) => Math.abs(total)));
const STRATEGY_BARS: Bar[] = strategies.map(({ name, total }) => ({
	name,
	shows: signed(total),
	share: Math.abs(total) / largest,
	tone: total > 0 ? BarTone.Gain : BarTone.Loss,
}));

const BarsPicture = ({ bars, label }: { bars: Bar[]; label: string }) => (
	<Drawing label={label} width={WIDTH} height={bars.length * BAR_ROW - 14}>
		<BarRows bars={bars} width={WIDTH} />
	</Drawing>
);

const readAloud = (bars: Bar[]) =>
	bars.map(({ name, shows }) => `${name}: ${shows}`).join(". ");

const EXAMPLES: { asks: string; answer: string; picture: ReactNode }[] = [
	{
		asks: "I want to buy 0.2 lots of EURUSD at 1.10 with a stop at 1.09. Does that fit my rules?",
		answer: `No. You'd risk ${formatMoney(RISK)}, and your limit is ${formatMoney(LIMIT)} a trade. The most you could buy is 0.1 lots.`,
		picture: <RiskPicture />,
	},
	{
		asks: "How much do I lose if all my stops get hit?",
		answer: `${OPEN_RISK} on two trades. Your USTEC long has no stop, so its risk is unknown.`,
		picture: <BarsPicture bars={OPEN_BARS} label={readAloud(OPEN_BARS)} />,
	},
	{
		asks: "How have my strategies done since July?",
		answer:
			"London breakout and New York retest are both up. Range fade lost almost half of what they made.",
		picture: (
			<BarsPicture bars={STRATEGY_BARS} label={readAloud(STRATEGY_BARS)} />
		),
	},
];

/** A question, the answer, and a drawing of the numbers in it. */
export const AskExamples = () => (
	<ul className="space-y-16 lg:space-y-20">
		{EXAMPLES.map(({ asks, answer, picture }) => (
			<li
				key={asks}
				className="grid items-start gap-x-20 gap-y-6 lg:grid-cols-2"
			>
				<Prompt isLarge text={asks} className="max-w-[36rem]" />
				<div className="max-w-[30rem] space-y-6 lg:pt-1">
					<p className="text-lg/6 text-pretty sm:text-[1.125rem] sm:leading-7">
						{answer}
					</p>
					{picture}
				</div>
			</li>
		))}
	</ul>
);
