import { Flag } from "lucide-react";
import { type CSSProperties, type ReactNode, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useScrollPlay } from "@/hooks/use-scroll-play";
import { ScrollPart } from "@/hooks/use-scroll-progress";
import { formatMoney } from "@/lib/currency";
import { checkPlan, LOTS, PLAN } from "@/lib/landing-rules";
import { brokenRulesOf, type RuleResult } from "@/lib/risk-rule-evaluation";
import {
	keptRulesText,
	logButtonText,
	ruleSentenceOf,
} from "@/lib/rule-check-text";
import { cn } from "@/lib/utils";
import { Place } from "./links";
import { BigTitle, Lead, WIDTH } from "./scene";

/** The size grows with the scroll, from inside every rule to past two of them. */
const PLAYED = { from: 0.05, to: 0.22, start: 0.1, end: 0.85 };

const lotsAt = (progress: number) => {
	const share = (progress - PLAYED.start) / (PLAYED.end - PLAYED.start);
	const lots =
		PLAYED.from + (PLAYED.to - PLAYED.from) * Math.min(1, Math.max(0, share));
	return Math.round(lots * 100) / 100;
};

const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
	<div>
		<dt className="mb-1 text-xs text-muted-foreground">{label}</dt>
		<dd className="flex h-8 items-center rounded-md bg-field px-2.5 text-sm">
			{children}
		</dd>
	</div>
);

function BrokenRules({
	outcomes,
	isTaken,
}: {
	outcomes: RuleResult[];
	isTaken: boolean;
}) {
	return (
		// A screen reader hears the changes of the visitor, and not those of the scroll.
		<div
			aria-live={isTaken ? "polite" : "off"}
			className="min-h-[5.25rem] space-y-1.5 text-sm"
		>
			<p className="text-muted-foreground">Your rules</p>
			{brokenRulesOf(outcomes).map((rule) => (
				<p
					key={rule.kind}
					className="flex animate-in gap-2 duration-300 ease-smooth fade-in slide-in-from-left-2"
				>
					<Flag
						aria-hidden
						strokeWidth={1.5}
						className="mt-px size-4 shrink-0 text-warning"
					/>
					{ruleSentenceOf(rule, "USD", "UTC", formatMoney)}
				</p>
			))}
			<p className="text-muted-foreground">{keptRulesText(outcomes)}</p>
		</div>
	);
}

function SizeSlider({
	lots,
	onChange,
}: {
	lots: number;
	onChange: (lots: number) => void;
}) {
	const id = useId();
	return (
		<div>
			<div className="mb-2 flex items-baseline justify-between">
				<label htmlFor={id} className="text-sm font-medium">
					Size, lots
				</label>
				<output htmlFor={id} className="text-2xl font-medium">
					{lots.toFixed(2)}
				</output>
			</div>
			<input
				id={id}
				type="range"
				{...LOTS}
				value={lots}
				onChange={(event) => onChange(Number(event.target.value))}
				className="h-8 w-full cursor-grab accent-foreground active:cursor-grabbing"
			/>
		</div>
	);
}

/** The panel of "Log trade". Its sentences and its button come from the app. */
function LogPanel({
	lots,
	isTaken,
	onChange,
}: {
	lots: number;
	isTaken: boolean;
	onChange: (lots: number) => void;
}) {
	const [isLogged, setIsLogged] = useState(false);
	const reasonId = useId();
	const { risk, percent, reward, outcomes } = checkPlan(lots);
	const broken = brokenRulesOf(outcomes);
	const figures = [
		["You risk", formatMoney(risk)],
		["Of balance", `${percent.toFixed(2)}%`],
		["Could make", `${reward.toFixed(1)}R`],
	];
	return (
		<section
			aria-label="Try the rule check"
			className="w-full max-w-[27rem] space-y-5 rounded-xl bg-background p-5 shadow-2xl shadow-black/25 ring-1 ring-edge"
		>
			<h3 className="text-xl font-medium">Log trade</h3>
			<dl className="grid grid-cols-2 gap-3">
				<Fact label="Symbol">{PLAN.symbol} Long</Fact>
				<Fact label="Entry">{PLAN.entry.toFixed(2)}</Fact>
				<Fact label="Stop">{PLAN.stop.toFixed(2)}</Fact>
				<Fact label="Target">{PLAN.target.toFixed(2)}</Fact>
			</dl>
			<SizeSlider
				lots={lots}
				onChange={(next) => {
					setIsLogged(false);
					onChange(next);
				}}
			/>
			<dl className="flex justify-between">
				{figures.map(([label, value]) => (
					<div key={label}>
						<dt className="text-xs text-muted-foreground">{label}</dt>
						<dd className="text-lg font-medium">{value}</dd>
					</div>
				))}
			</dl>
			<BrokenRules outcomes={outcomes} isTaken={isTaken} />
			<div
				className={cn(
					"space-y-1.5 transition-opacity duration-300",
					broken.length === 0 && "invisible opacity-0",
				)}
			>
				<label htmlFor={reasonId} className="text-sm font-medium">
					Why take it anyway? (optional)
				</label>
				<Textarea
					id={reasonId}
					rows={1}
					className="min-h-8 text-pen not-placeholder-shown:bg-pen-wash"
					placeholder="One line is enough."
				/>
			</div>
			<div>
				<Button
					variant={broken.length > 0 ? "warning" : "default"}
					className="h-10 w-full"
					onClick={() => setIsLogged(true)}
				>
					{logButtonText(broken)}
				</Button>
				<output className="mt-2 block min-h-[1.125rem] text-center text-sm text-muted-foreground">
					{isLogged && "This is a demo, so nothing is saved."}
				</output>
			</div>
		</section>
	);
}

export function RulesFirst() {
	const { scene, value, isTaken, take } = useScrollPlay(
		ScrollPart.Pinned,
		lotsAt,
	);
	return (
		<section
			ref={scene}
			id={Place.Rules}
			className="scene scene-pinned relative"
			style={{ "--long": "240vh" } as CSSProperties}
		>
			<div className="scene-stage flex flex-col justify-center py-16">
				<div
					className={cn(
						WIDTH,
						"grid items-center gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]",
					)}
				>
					<div>
						<BigTitle
							className="text-[clamp(2.75rem,5.6vw,4.75rem)] leading-[0.98]"
							secondClassName="md:pl-0"
							first="See when a trade"
							second="breaks your rules."
						/>
						<Lead className="mt-8">
							Set your own limits: risk per trade, trades per day, daily loss,
							and a break after losses. The form shows which limits a trade
							breaks before you log it. You can still log it and write down why.
						</Lead>
						<p className="mt-4 text-base text-muted-foreground max-lg:hidden">
							Drag the size to break a rule.
						</p>
					</div>
					<div className="flex justify-center lg:justify-end">
						<LogPanel lots={value} isTaken={isTaken} onChange={take} />
					</div>
				</div>
			</div>
		</section>
	);
}
