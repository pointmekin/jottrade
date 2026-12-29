import { useState } from "react";
import { usePlayInView } from "@/hooks/use-play-in-view";
import { formatMoney } from "@/lib/currency";
import { SAMPLE_HABITS, withoutHabits } from "@/lib/landing-sample";
import { plural } from "@/lib/risk-rule-format";
import { cn } from "@/lib/utils";
import { Place } from "./links";
import { PenStroke } from "./pen";
import { BigTitle, Lead, WIDTH } from "./scene";
import { during, signed } from "./values";

const WIDTH_PX = 640;
const HEIGHT_PX = 260;
const WORST = SAMPLE_HABITS[0];

type Points = ReturnType<typeof withoutHabits>["points"];

/** One scale for each choice, so a line that rises really is higher. */
const every = withoutHabits(SAMPLE_HABITS.map(({ name }) => name)).points;
const top = Math.max(
	...every.flatMap((point) => [point.actual, point.without]),
);
const bottom = Math.min(...every.map(({ actual }) => actual));
const yOf = (value: number) =>
	6 + ((top - value) / (top - bottom)) * (HEIGHT_PX - 12);

/** Results move in steps, because they change only when a trade closes. */
function stepPath(points: Points, line: "actual" | "without") {
	const step = WIDTH_PX / points.length;
	return points
		.map((point, index) => {
			const y = yOf(point[line]).toFixed(1);
			const x = ((index + 1) * step).toFixed(1);
			return index === 0 ? `M0 ${y}H${x}` : `V${y}H${x}`;
		})
		.join("");
}

const ACTUAL_PATH = stepPath(every, "actual");

function HabitRow({
	habit,
	isSkipped,
	onToggle,
}: {
	habit: (typeof SAMPLE_HABITS)[number];
	isSkipped: boolean;
	onToggle: () => void;
}) {
	return (
		<button
			type="button"
			aria-pressed={isSkipped}
			onClick={onToggle}
			className={cn(
				"relative grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 rounded-lg px-4 py-3 text-left transition-colors duration-150 hover:bg-hover sm:grid-cols-[9rem_minmax(0,1fr)_6.5rem]",
				isSkipped && "bg-pressed hover:bg-pressed",
			)}
		>
			<span>
				<span className="block text-lg font-medium">{habit.name}</span>
				<span className="text-sm text-muted-foreground">
					{plural(habit.count, "trade")}
				</span>
			</span>
			<span aria-hidden className="h-1.5 max-sm:hidden">
				<span
					className="scene-part ml-auto block h-full origin-right bg-destructive [transform:scaleX(var(--e))]"
					style={during(0.05, 0.5, {
						width: `${(habit.total / WORST.total) * 100}%`,
					})}
				/>
			</span>
			<span className="text-right text-lg">{signed(habit.total)}</span>
			{habit === WORST && (
				<PenStroke
					shape="circle"
					className="absolute -top-2 -right-3 h-[calc(100%+1rem)] w-36"
					style={during(0.55, 0.95)}
				/>
			)}
		</button>
	);
}

function ResultLines({ without }: { without: Points }) {
	const dashed = stepPath(without, "without");
	return (
		<svg
			viewBox={`0 0 ${WIDTH_PX} ${HEIGHT_PX}`}
			preserveAspectRatio="none"
			aria-hidden="true"
			className="h-56 w-full overflow-visible sm:h-72"
		>
			<line
				x1={0}
				x2={WIDTH_PX}
				y1={yOf(0)}
				y2={yOf(0)}
				vectorEffect="non-scaling-stroke"
				className="stroke-edge"
			/>
			<path
				d={dashed}
				// Chrome moves the line to its new place. Other browsers put it there at once.
				style={{ d: `path("${dashed}")` } as React.CSSProperties}
				fill="none"
				strokeWidth={2}
				strokeDasharray="2 4"
				vectorEffect="non-scaling-stroke"
				className="stroke-muted-foreground transition-[d] duration-500 ease-smooth"
			/>
			<path
				d={ACTUAL_PATH}
				fill="none"
				strokeWidth={2}
				vectorEffect="non-scaling-stroke"
				className="stroke-foreground"
			/>
		</svg>
	);
}

/** What each habit came to, and the result without the ones that the visitor skips. */
export function HabitsScene() {
	const scene = usePlayInView<HTMLDivElement>();
	const [skipped, setSkipped] = useState([WORST.name]);
	const { points, actual, without, skipped: count } = withoutHabits(skipped);
	const toggle = (name: string) =>
		setSkipped((names) =>
			names.includes(name)
				? names.filter((each) => each !== name)
				: [...names, name],
		);
	return (
		<section
			id={Place.Habits}
			className="overflow-x-clip bg-card py-24 lg:py-36"
		>
			<div className={WIDTH}>
				<BigTitle first="What each mistake" second="costs you." />
				<Lead className="mt-8 md:ml-(--poster-step)">
					Tag a trade as chased, revenge trading or moved stop. JotTrade adds up
					the results of each tag, and shows what your result would be without
					those trades.
				</Lead>
				<div
					ref={scene}
					className="scene mt-14 grid items-center gap-x-16 gap-y-12 lg:grid-cols-2"
				>
					<fieldset className="min-w-0 space-y-1">
						<legend className="mb-3 px-4 text-base text-muted-foreground">
							Press a mistake to leave its trades out.
						</legend>
						{SAMPLE_HABITS.map((habit) => (
							<HabitRow
								key={habit.name}
								habit={habit}
								isSkipped={skipped.includes(habit.name)}
								onToggle={() => toggle(habit.name)}
							/>
						))}
					</fieldset>
					<div>
						<div aria-live="polite" className="mb-6 min-h-20">
							<p className="text-[clamp(1.625rem,3vw,2.5rem)] leading-tight font-medium tracking-[-0.03em]">
								{count === 0
									? `Your result: ${signed(actual)}`
									: `Without them: ${signed(without)}`}
							</p>
							<p className="mt-1 text-base text-muted-foreground">
								{count === 0
									? "Press a mistake to see your result without its trades."
									: `${formatMoney(without - actual)} better than your ${signed(actual)}. This is hindsight, not a forecast.`}
							</p>
						</div>
						<ResultLines without={points} />
						<p className="mt-3 flex gap-5 text-sm text-muted-foreground">
							<span className="flex items-center gap-2">
								<span className="w-5 border-t-2 border-foreground" />
								Your result
							</span>
							<span className="flex items-center gap-2">
								<span className="w-5 border-t-2 border-dashed border-muted-foreground" />
								Without them
							</span>
						</p>
					</div>
				</div>
			</div>
		</section>
	);
}
