import type { CSSProperties, KeyboardEvent } from "react";
import { StripBars } from "@/components/period/strip-bars";
import { MonthLabels, Selection } from "@/components/period/strip-marks";
import { useScrollPlay } from "@/hooks/use-scroll-play";
import { ScrollPart } from "@/hooks/use-scroll-progress";
import { type StripDraft, useStripDraft } from "@/hooks/use-strip-draft";
import { useStripDrag } from "@/hooks/use-strip-drag";
import {
	SAMPLE_DAYS,
	SAMPLE_RESULTS,
	SAMPLE_TODAY,
	SampleStrategy,
	type SampleTrade,
	sumOf,
	tradesIn,
} from "@/lib/landing-sample";
import {
	addDays,
	type DayRange,
	rangeLabel,
	rangeLength,
	StripUnit,
	shiftRange,
} from "@/lib/period-strip";
import { plural } from "@/lib/risk-rule-format";
import { cn } from "@/lib/utils";
import { BigTitle, Lead, WIDTH } from "./scene";
import { signed } from "./values";

const LENGTH = rangeLength(SAMPLE_DAYS);
const BIG_STEP = 5;
const WINDOW_DAYS = 62;
const KEY_STEP: Record<string, number> = {
	ArrowLeft: -1,
	ArrowDown: -1,
	ArrowRight: 1,
	ArrowUp: 1,
};

/** The chosen days slide along the strip with the scroll. */
function rangeAt(progress: number): DayRange {
	const start = Math.round(progress * (LENGTH - WINDOW_DAYS));
	const from = addDays(SAMPLE_DAYS.from, start);
	return { from, to: addDays(from, WINDOW_DAYS - 1) };
}

function Strip({ draft }: { draft: StripDraft }) {
	const { shown } = draft;
	const drag = useStripDrag({
		unit: StripUnit.Day,
		days: SAMPLE_DAYS,
		today: SAMPLE_TODAY,
		draft,
	});
	const onKeyDown = (event: KeyboardEvent) => {
		const step = KEY_STEP[event.key];
		if (!step || event.altKey || event.ctrlKey || event.metaKey) return;
		event.preventDefault();
		const steps = event.shiftKey ? step * BIG_STEP : step;
		const next = shiftRange(
			shown,
			steps,
			StripUnit.Day,
			SAMPLE_DAYS.to,
			SAMPLE_TODAY,
		);
		if (next.from >= SAMPLE_DAYS.from) draft.step(next);
	};
	return (
		<div
			role="slider"
			tabIndex={0}
			aria-label="Days of the sample"
			aria-valuemin={1}
			aria-valuemax={LENGTH}
			aria-valuenow={rangeLength({ from: SAMPLE_DAYS.from, to: shown.to })}
			aria-valuetext={rangeLabel(shown, SAMPLE_TODAY)}
			className="group/strip relative h-28 cursor-crosshair touch-pan-y rounded-sm select-none sm:h-36"
			onKeyDown={onKeyDown}
			onPointerDown={drag.start}
			onPointerMove={drag.move}
			onPointerUp={drag.end}
			onPointerCancel={drag.cancel}
		>
			<div className="absolute inset-x-0 top-0 bottom-5">
				<StripBars results={SAMPLE_RESULTS} days={SAMPLE_DAYS} />
				<Selection range={shown} days={SAMPLE_DAYS} />
			</div>
			<MonthLabels days={SAMPLE_DAYS} />
		</div>
	);
}

const LARGEST = Math.max(
	...Object.values(SampleStrategy).map((name) =>
		sumOf(
			tradesIn(SAMPLE_DAYS).filter(
				({ strategy, netPnl }) => strategy === name && netPnl > 0,
			),
		),
	),
);

function StrategyBar({
	name,
	trades,
}: {
	name: string;
	trades: SampleTrade[];
}) {
	const own = trades.filter(({ strategy }) => strategy === name);
	const total = sumOf(own);
	const share = Math.min(1, Math.abs(total) / (LARGEST / 3));
	return (
		<div>
			<dt className="flex justify-between gap-3 text-base">
				{name}
				<span className="text-muted-foreground">
					{plural(own.length, "trade")}
				</span>
			</dt>
			<dd>
				<span
					aria-hidden
					className={cn(
						"my-2 block h-1.5 origin-left transition-transform duration-150 ease-smooth",
						total < 0 ? "bg-destructive" : "bg-success",
					)}
					style={{ transform: `scaleX(${share})` }}
				/>
				<span className="text-lg">{signed(total)}</span>
			</dd>
		</div>
	);
}

function Numbers({ range }: { range: DayRange }) {
	const trades = tradesIn(range);
	const won = trades.filter(({ netPnl }) => netPnl > 0).length;
	const share = trades.length ? Math.round((won / trades.length) * 100) : 0;
	return (
		<div className="mt-8 grid gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
			<div>
				<p className="text-base text-muted-foreground">
					{rangeLabel(range, SAMPLE_TODAY)}
				</p>
				<p className="text-[clamp(2.5rem,5vw,4rem)] leading-tight font-medium tracking-[-0.04em]">
					{signed(sumOf(trades))}
				</p>
				<p className="text-base text-muted-foreground">
					{`${plural(trades.length, "trade")}, ${share}% won`}
				</p>
			</div>
			<dl className="grid content-center gap-x-10 gap-y-6 sm:grid-cols-3">
				{Object.values(SampleStrategy).map((name) => (
					<StrategyBar key={name} name={name} trades={trades} />
				))}
			</dl>
		</div>
	);
}

/** The period strip of the app. The scroll moves it until the visitor drags it. */
export function StripScene() {
	const { scene, value, take } = useScrollPlay(ScrollPart.Pinned, rangeAt);
	const draft = useStripDraft(value, take);
	return (
		<section
			ref={scene}
			className="scene scene-pinned relative"
			style={{ "--long": "220vh" } as CSSProperties}
		>
			<div className="scene-stage flex flex-col justify-center py-16">
				<div className={WIDTH}>
					<BigTitle first="Pick any dates." second="See those trades." />
					<Lead className="mt-6 mb-12 md:ml-(--poster-step)">
						Each bar is the profit or loss of one day. Drag across the bars to
						choose a week or a few months. The totals change to match, here and
						in the app.
					</Lead>
					<Strip draft={draft} />
					<Numbers range={draft.shown} />
				</div>
			</div>
		</section>
	);
}
