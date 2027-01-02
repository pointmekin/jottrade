import type { ReactNode } from "react";
import { BrandMark } from "@/components/brand-mark";
import { during, signed } from "@/components/landing/values";
import { usePlayInView } from "@/hooks/use-play-in-view";
import { formatMoney } from "@/lib/currency";
import { SAMPLE_HABITS, SAMPLE_TRADES } from "@/lib/landing-sample";
import { cn } from "@/lib/utils";
import { BarRows, Drawing } from "./picture-parts";
import { type Bar, BarTone } from "./picture-values";

const PIECE = 320;
const QUESTION = ["Which mistake has cost me", "the most since July?"];
const WORST = SAMPLE_HABITS[0];
const COST = formatMoney(Math.abs(WORST.total));
const LABEL = `You ask: ${QUESTION.join(" ")} Your AI tool gets the answer from the ${SAMPLE_TRADES.length} trades in JotTrade: ${WORST.name} cost you ${COST} over ${WORST.count} trades.`;

const HABIT_BARS: Bar[] = SAMPLE_HABITS.map(({ name, total }) => ({
	name,
	shows: signed(total),
	share: total / WORST.total,
	tone: BarTone.Loss,
}));

const Caption = ({ y, children }: { y: number; children: string }) => (
	<text y={y} className="fill-muted-foreground text-[15px]">
		{children}
	</text>
);

const Sheet = ({ height }: { height: number }) => (
	<rect width={PIECE} height={height} rx={12} className="fill-card" />
);

const Question = () => (
	<g className="scene-part scene-show" style={during(0, 0.14)}>
		<Caption y={-14}>You ask a question</Caption>
		<path
			d={`M0 0H${PIECE - 14}a14 14 0 0 1 14 14V78a14 14 0 0 1-14 14H14a14 14 0 0 1-14-14Z`}
			className="fill-pen-wash"
		/>
		{QUESTION.map((line, index) => (
			<text
				key={line}
				x={20}
				y={41 + index * 25}
				className="fill-pen text-[18px]"
			>
				{line}
			</text>
		))}
	</g>
);

const ZERO = 122;
const TALLEST = 84;
const MARGIN = 20;
const LARGEST = Math.max(
	...SAMPLE_TRADES.map(({ netPnl }) => Math.abs(netPnl)),
);
const STEP = (PIECE - 2 * MARGIN) / SAMPLE_TRADES.length;

/** Each trade of the sample is one bar: up for a win, down for a loss. */
const TRADE_BARS = SAMPLE_TRADES.map(({ netPnl, habits }, index) => {
	const height = Math.max(1, (Math.abs(netPnl) / LARGEST) * TALLEST);
	return {
		x: MARGIN + index * STEP,
		y: netPnl > 0 ? ZERO - height : ZERO,
		width: STEP * 0.7,
		height,
		isWin: netPnl > 0,
		isFound: habits.includes(WORST.name),
	};
});

const Journal = () => (
	<g>
		<Caption y={-14}>JotTrade finds the trades</Caption>
		<Sheet height={220} />
		<svg x={MARGIN} y={17} width={18} height={18} aria-hidden="true">
			<BrandMark />
		</svg>
		<text x={MARGIN + 25} y={32} className="fill-foreground text-[15px]">
			{SAMPLE_TRADES.length} trades
		</text>
		{TRADE_BARS.map(({ isWin, isFound, ...bar }) => (
			<rect key={bar.x} {...bar} className="fill-input/45" />
		))}
		<g className="scene-part scene-show" style={during(0.34, 0.56)}>
			{TRADE_BARS.filter(({ isFound }) => isFound).map(
				({ isWin, isFound, ...bar }) => (
					<rect
						key={bar.x}
						{...bar}
						x={bar.x - 0.6}
						width={bar.width + 1.2}
						className={isWin ? BarTone.Gain : BarTone.Loss}
					/>
				),
			)}
			<text x={MARGIN} y={200} className="fill-foreground text-[15px]">
				{WORST.count} tagged “{WORST.name}”
			</text>
		</g>
	</g>
);

const Answer = () => (
	<g className="scene-part scene-show" style={during(0.72, 0.92)}>
		<Caption y={-14}>Your AI tool answers</Caption>
		<Sheet height={220} />
		<text
			x={MARGIN}
			y={40}
			className="fill-foreground text-[20px] font-medium tracking-[-0.01em]"
		>
			“{WORST.name}” cost you {COST}.
		</text>
		<g transform={`translate(${MARGIN} 70)`}>
			<BarRows bars={HABIT_BARS} width={PIECE - 2 * MARGIN} />
		</g>
	</g>
);

/** From the left to the right, or down with a turn. */
const Arrow = ({ length, at }: { length: number; at: [number, number] }) => (
	<g
		className="scene-part scene-show fill-none stroke-faint"
		strokeWidth={1.5}
		strokeLinecap="round"
		strokeLinejoin="round"
		style={during(...at)}
	>
		<path d={`M0 0H${length}m-7-6 7 6-7 6`} />
	</g>
);

const At = ({
	x = 0,
	y = 0,
	turn = 0,
	children,
}: {
	x?: number;
	y?: number;
	turn?: number;
	children: ReactNode;
}) => <g transform={`translate(${x} ${y}) rotate(${turn})`}>{children}</g>;

const FIRST_ARROW: [number, number] = [0.16, 0.3];
const SECOND_ARROW: [number, number] = [0.58, 0.7];

/** How a question becomes an answer. The two drawings have the same parts: in a row, and below each other. */
export function FlowPicture({ className }: { className?: string }) {
	const scene = usePlayInView<HTMLDivElement>();
	return (
		<div ref={scene} className={cn("scene [--time:3200ms]", className)}>
			<Drawing
				label={LABEL}
				width={1160}
				height={252}
				className="max-lg:hidden"
			>
				<At y={94}>
					<Question />
				</At>
				<At x={338} y={140}>
					<Arrow length={64} at={FIRST_ARROW} />
				</At>
				<At x={420} y={30}>
					<Journal />
				</At>
				<At x={758} y={140}>
					<Arrow length={64} at={SECOND_ARROW} />
				</At>
				<At x={840} y={30}>
					<Answer />
				</At>
			</Drawing>
			<Drawing
				label={LABEL}
				width={PIECE}
				height={756}
				className="max-w-[26rem] lg:hidden"
			>
				<At y={30}>
					<Question />
				</At>
				<At x={PIECE / 2} y={134} turn={90}>
					<Arrow length={36} at={FIRST_ARROW} />
				</At>
				<At y={208}>
					<Journal />
				</At>
				<At x={PIECE / 2} y={440} turn={90}>
					<Arrow length={36} at={SECOND_ARROW} />
				</At>
				<At y={516}>
					<Answer />
				</At>
			</Drawing>
		</div>
	);
}
