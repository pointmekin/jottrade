import { Check, Flag } from "lucide-react";
import { TraderNote } from "@/components/trader-note";
import { usePlayInView } from "@/hooks/use-play-in-view";
import {
	LAST_TRADES,
	SAMPLE_RESULTS,
	SAMPLE_TODAY,
	sumOf,
	tradesIn,
} from "@/lib/landing-sample";
import { plural } from "@/lib/risk-rule-format";
import { cn } from "@/lib/utils";
import { Deck } from "./deck";
import { Place } from "./links";
import { Phone, PhoneTabs, Picture } from "./mock-parts";
import { PenStroke } from "./pen";
import { BigTitle, Lead, WIDTH } from "./scene";
import { during, signed } from "./values";

const MONTH = { from: "2026-12-01", to: SAMPLE_TODAY };
const FIRST_COLUMN = 2;
const MONTH_CELLS = Array.from({ length: 23 }, (_, index) => index + 1).filter(
	(day) => ![0, 6].includes((day - 1 + FIRST_COLUMN) % 7),
);

/** December in weekdays, with the result of each day. */
function CalendarScreen() {
	const trades = tradesIn(MONTH);
	return (
		<div className="flex-1 px-4 text-sm">
			<p className="text-2xl font-medium">Calendar</p>
			<p className="mt-3 flex justify-between text-base">
				December
				<span>{signed(sumOf(trades))}</span>
			</p>
			<p className="mb-3 text-muted-foreground">
				{plural(trades.length, "trade")}
			</p>
			<div className="grid grid-cols-5 gap-1">
				{["Mon", "Tue", "Wed", "Thu", "Fri"].map((name) => (
					<span key={name} className="pb-1 text-center text-xs text-faint">
						{name}
					</span>
				))}
				<span />
				{[...MONTH_CELLS, 24].map((day) => {
					const key = `2026-12-${String(day).padStart(2, "0")}`;
					const result = SAMPLE_RESULTS[key]?.netPnl ?? 0;
					return (
						<span
							key={key}
							className={cn(
								"flex h-[52px] flex-col justify-between rounded-md bg-secondary p-1.5 text-xs",
								result > 0 && "bg-success-wash",
								result < 0 && "bg-destructive-wash",
							)}
						>
							<span className="text-muted-foreground">{day}</span>
							{result !== 0 && (
								<span className="text-[10.5px] tracking-tight">
									{`${result > 0 ? "+" : "-"}${Math.abs(Math.round(result))}`}
								</span>
							)}
						</span>
					);
				})}
			</div>
			<p className="mt-5 mb-2 font-medium">Dec 23</p>
			<TraderNote>{LAST_TRADES[2].note}</TraderNote>
		</div>
	);
}

function PromiseScreen() {
	return (
		<div className="flex-1 space-y-3 px-4 text-sm">
			<p className="text-2xl font-medium">Week of Dec 14</p>
			<div className="rounded-lg bg-card p-3.5">
				<p className="mb-3 text-lg font-medium">
					Did you keep your last promise?
				</p>
				<TraderNote>No new trade for 30 minutes after a loss.</TraderNote>
				<p className="relative mt-3 flex w-fit items-center gap-1.5 rounded-md bg-field px-3 py-2">
					<Check className="size-4 text-success" />
					Kept it
					<PenStroke
						shape="circle"
						className="absolute -inset-x-3 -inset-y-2 h-[calc(100%+1rem)] w-[calc(100%+1.5rem)]"
						style={during(0.7, 0.9)}
					/>
				</p>
			</div>
			<div className="rounded-lg bg-card p-3.5">
				<p className="mb-2 text-lg font-medium">Rules this week</p>
				<p className="flex gap-2">
					<Flag strokeWidth={1.5} className="mt-px size-4 text-warning" />
					You risked $126.00. Your rule is $100.00.
				</p>
			</div>
			<div className="rounded-lg bg-card p-3.5">
				<p className="mb-3 text-lg font-medium">
					One thing to do differently next week
				</p>
				<TraderNote>Walk away after the second loss of the day.</TraderNote>
			</div>
		</div>
	);
}

const OPENING = during(0, 0.6);
const CAPTION =
	"mb-5 max-w-64 text-[1.375rem] leading-7 font-medium tracking-[-0.02em]";

/** Three phones. The one in the middle works. */
export function ReviewPhones() {
	const scene = usePlayInView<HTMLDivElement>();
	return (
		<section id={Place.Reviews} className="overflow-x-clip py-24 lg:py-36">
			<div className={WIDTH}>
				<BigTitle first="Review trades" second="on your phone." />
				<Lead className="mt-8 md:ml-(--poster-step)">
					Swipe through the trades you have not reviewed yet. At the end of the
					week, see which rules you broke and write down one thing to change.
				</Lead>
			</div>
			<div
				ref={scene}
				className="scene mt-16 flex flex-col items-center justify-center gap-16 lg:flex-row lg:items-start lg:gap-0 xl:gap-20"
			>
				<figure
					className="max-lg:order-2 lg:mt-28 scene-part lg:[transform:translateX(calc((1-var(--e))*-120px))_rotate(calc(-7deg-(1-var(--e))*14deg))]"
					style={OPENING}
				>
					<figcaption className={`${CAPTION} lg:max-xl:pl-5`}>
						The calendar shows the result of each day.
					</figcaption>
					<Picture label="The Calendar page: December, with the result of each day.">
						<Phone>
							<CalendarScreen />
							<PhoneTabs active="Calendar" />
						</Phone>
					</Picture>
				</figure>
				<figure className="relative z-10">
					<figcaption className={CAPTION}>
						Try it: swipe right if reviewed, left for later.
					</figcaption>
					<Phone>
						<Deck />
					</Phone>
				</figure>
				<figure
					className="max-lg:order-3 lg:mt-40 scene-part lg:[transform:translateX(calc((1-var(--e))*120px))_rotate(calc(6deg+(1-var(--e))*14deg))]"
					style={OPENING}
				>
					<figcaption className={CAPTION}>
						The weekly review checks your last promise.
					</figcaption>
					<Picture label="A weekly review: the last promise, kept, and one new promise for the next week.">
						<Phone>
							<PromiseScreen />
							<PhoneTabs active="Reviews" />
						</Phone>
					</Picture>
				</figure>
			</div>
		</section>
	);
}
