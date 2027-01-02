import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { format } from "date-fns";
import { Check, Flag, type LucideIcon, Minus } from "lucide-react";
import { useState } from "react";
import { TraderNote } from "@/components/trader-note";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAccounts } from "@/hooks/use-accounts";
import { authClient } from "@/lib/auth-client";
import {
	CriterionResult,
	PlanAdherence,
	type PlaybookCheck,
} from "@/lib/playbook-check";
import { invalidateTradeQueries, QueryKey } from "@/lib/query-keys";
import { cn } from "@/lib/utils";
import {
	getPlaybookCheck,
	savePlaybookCheck,
} from "@/server/playbookCheckActions";
import { DisclosureLine } from "./disclosure-line";

type Loaded = Awaited<ReturnType<typeof getPlaybookCheck>>;
type Answers = Record<string, CriterionResult>;

const RESULT_LABELS: Record<CriterionResult, string> = {
	[CriterionResult.Followed]: "Followed",
	[CriterionResult.Broke]: "Broke",
};

const CHOSEN_CLASS: Record<CriterionResult, string> = {
	[CriterionResult.Followed]: "border-success bg-success-wash text-success",
	[CriterionResult.Broke]: "border-warning bg-warning-wash text-warning",
};

const NO_ANSWER_MARK = {
	Icon: Minus,
	label: "No answer",
	className: "text-faint",
};

const RESULT_MARKS: Record<
	CriterionResult,
	{ Icon: LucideIcon; label: string; className: string }
> = {
	[CriterionResult.Followed]: {
		Icon: Check,
		label: RESULT_LABELS[CriterionResult.Followed],
		className: "text-success",
	},
	[CriterionResult.Broke]: {
		Icon: Flag,
		label: RESULT_LABELS[CriterionResult.Broke],
		className: "text-warning",
	},
};

export function TradePlaybookCheck({ tradeId }: { tradeId: number }) {
	const { activeAccount } = useAccounts();
	const { data: session } = authClient.useSession();
	const portfolioId = activeAccount?.id;
	const userId = session?.user.id;
	const query = useQuery({
		queryKey: [QueryKey.PlaybookCheck, userId, portfolioId, tradeId],
		queryFn: () =>
			getPlaybookCheck({
				data: { portfolioId: portfolioId as number, id: tradeId },
			}),
		enabled: !!userId && portfolioId !== undefined,
	});
	if (query.isError)
		return (
			<p role="alert" className="text-sm">
				The check of your strategy did not load.{" "}
				<Button variant="outline" size="sm" onClick={() => query.refetch()}>
					Retry
				</Button>
			</p>
		);
	if (!query.data || !portfolioId)
		return (
			<p className="flex min-h-[30px] items-center text-sm text-muted-foreground pointer-coarse:min-h-11">
				Did you follow your strategy?
			</p>
		);
	if (!query.data.strategy && !query.data.check) return null;
	return (
		<DisclosureLine
			label="Did you follow your strategy?"
			defaultOpen
			{...playbookLine(query.data)}
		>
			<section className="space-y-3" aria-label="Playbook check">
				<CheckPanel
					data={query.data}
					portfolioId={portfolioId}
					tradeId={tradeId}
					reload={() => query.refetch()}
				/>
			</section>
		</DisclosureLine>
	);
}

const followedCount = (check: PlaybookCheck) =>
	check.items.filter((item) => item.result === CriterionResult.Followed).length;

function playbookLine({ check, strategy, isStale }: Loaded) {
	if (check)
		return {
			value: `${followedCount(check)} of ${check.items.length} followed${isStale ? ", old rules" : ""}`,
			isWarning: check.result !== PlanAdherence.Followed,
		};
	if (!strategy) return { value: "No strategy" };
	return {
		value: strategy.criteria.length ? "Not checked" : "No rules yet",
	};
}

function CheckPanel({
	data,
	portfolioId,
	tradeId,
	reload,
}: {
	data: Loaded;
	portfolioId: number;
	tradeId: number;
	reload: () => void;
}) {
	const [isEditing, setIsEditing] = useState(false);
	const { strategy, check, isStale } = data;
	const saved = check && (
		<CheckSummary
			check={check}
			notice={isStale ? staleNotice(check, strategy) : undefined}
		/>
	);
	if (!strategy?.criteria.length)
		return (
			<>
				{saved}
				<MissingPlaybook hasStrategy={!!strategy} />
			</>
		);
	if (check && !isEditing)
		return (
			<>
				{saved}
				<Button variant="outline" onClick={() => setIsEditing(true)}>
					Check again
				</Button>
			</>
		);
	return (
		<>
			{saved}
			<CheckForm
				data={data}
				portfolioId={portfolioId}
				tradeId={tradeId}
				initial={check && !isStale ? answersOf(check) : {}}
				onDone={() => setIsEditing(false)}
				onCancel={check ? () => setIsEditing(false) : undefined}
				reload={reload}
			/>
		</>
	);
}

function MissingPlaybook({ hasStrategy }: { hasStrategy: boolean }) {
	if (!hasStrategy)
		return (
			<p className="text-sm text-muted-foreground">
				Assign a strategy to check this trade against its rules.
			</p>
		);
	return (
		<p className="text-sm text-muted-foreground">
			This strategy has no rules yet.{" "}
			<Link to="/insights/strategies" className="underline underline-offset-4">
				Add rules
			</Link>
		</p>
	);
}

function CheckSummary({
	check,
	notice,
}: {
	check: PlaybookCheck;
	notice?: string;
}) {
	const isFollowed = check.result === PlanAdherence.Followed;
	return (
		<div className="space-y-2">
			<div className="flex flex-wrap items-center gap-2">
				<Badge variant={isFollowed ? "secondary" : "warning"}>
					{isFollowed ? "You followed it" : "You broke it"}
				</Badge>
				<span className="text-xs text-muted-foreground">
					{followedCount(check)} of {check.items.length} followed,{" "}
					{format(new Date(check.checkedAt), "MMM d, yyyy")}
				</span>
			</div>
			<ul className="space-y-1 text-sm">
				{check.items.map((item) => (
					<li key={item.id} className="flex items-start gap-2">
						<ResultMark result={item.result} />
						<span>{item.text}</span>
					</li>
				))}
			</ul>
			{notice && <p className="text-sm text-warning">{notice}</p>}
		</div>
	);
}

function ResultMark({ result }: { result: CriterionResult | null }) {
	const { Icon, label, className } = result
		? RESULT_MARKS[result]
		: NO_ANSWER_MARK;
	return (
		<span title={label} className="mt-0.5 shrink-0">
			<Icon aria-hidden strokeWidth={1.5} className={cn("size-4", className)} />
			<span className="sr-only">{label}:</span>
		</span>
	);
}

function CheckForm({
	data,
	portfolioId,
	tradeId,
	initial,
	onDone,
	onCancel,
	reload,
}: {
	data: Loaded;
	portfolioId: number;
	tradeId: number;
	initial: Answers;
	onDone: () => void;
	onCancel?: () => void;
	reload: () => void;
}) {
	const queryClient = useQueryClient();
	const [answers, setAnswers] = useState<Answers>(initial);
	const strategy = data.strategy as NonNullable<Loaded["strategy"]>;
	const isComplete = strategy.criteria.every(
		(criterion) => !criterion.required || answers[criterion.id],
	);
	const save = useMutation({
		mutationFn: () =>
			savePlaybookCheck({
				data: {
					portfolioId,
					id: tradeId,
					expectedRevision: data.revision,
					criteriaVersion: strategy.criteriaVersion,
					results: answers,
				},
			}),
		onSuccess: async () => {
			await invalidateTradeQueries(queryClient);
			onDone();
		},
	});
	return (
		<div className="space-y-3">
			<div className="space-y-3">
				{strategy.criteria.map((criterion) => (
					<div
						key={criterion.id}
						role="radiogroup"
						aria-label={criterion.text}
						className="space-y-2"
					>
						<p className="text-sm">
							{criterion.text}
							{!criterion.required && (
								<span className="text-muted-foreground"> (optional)</span>
							)}
						</p>
						<div className="flex shrink-0 gap-2">
							{Object.values(CriterionResult).map((result) => (
								<label
									key={result}
									className={cn(
										"flex min-h-10 min-w-20 cursor-pointer items-center justify-center gap-1 rounded-md bg-field px-3 text-sm sm:min-h-[30px]",
										"has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
										answers[criterion.id] === result && CHOSEN_CLASS[result],
									)}
								>
									<input
										type="radio"
										className="sr-only"
										name={`playbook-${tradeId}-${criterion.id}`}
										checked={answers[criterion.id] === result}
										onChange={() =>
											setAnswers({ ...answers, [criterion.id]: result })
										}
									/>
									{answers[criterion.id] === result && (
										<Check aria-hidden className="size-3.5" />
									)}
									{RESULT_LABELS[result]}
								</label>
							))}
						</div>
					</div>
				))}
			</div>
			{strategy.riskGuidance && (
				<div className="space-y-1 text-sm">
					<p className="text-xs text-muted-foreground">Risk guidance</p>
					<TraderNote>{strategy.riskGuidance}</TraderNote>
					<p className="text-muted-foreground">
						{data.initialRiskPercent
							? `Recorded initial risk: ${Number(data.initialRiskPercent).toFixed(2)}%`
							: "No initial risk recorded."}
					</p>
				</div>
			)}
			<div className="flex flex-wrap items-center gap-3">
				<Button
					disabled={!isComplete || save.isPending}
					onClick={() => save.mutate()}
				>
					Save check
				</Button>
				{onCancel && (
					<Button variant="ghost" onClick={onCancel}>
						Cancel
					</Button>
				)}
				{!isComplete && (
					<span className="text-xs text-muted-foreground">
						Answer each rule to save. An optional one can stay empty.
					</span>
				)}
			</div>
			{save.isError && (
				<p role="alert" className="text-sm text-warning">
					{save.error.message}{" "}
					<Button variant="outline" size="sm" onClick={reload}>
						Reload
					</Button>
				</p>
			)}
		</div>
	);
}

function answersOf(check: PlaybookCheck): Answers {
	return Object.fromEntries(
		check.items.flatMap((item) =>
			item.result ? [[item.id, item.result]] : [],
		),
	);
}

function staleNotice(check: PlaybookCheck, strategy: Loaded["strategy"]) {
	const checked = `Checked against ${check.strategyName} v${check.criteriaVersion}.`;
	if (!strategy) return `${checked} The trade has no strategy now.`;
	if (strategy.id !== check.strategyId)
		return `${checked} The trade now uses ${strategy.name}.`;
	return `${checked} The rules are now v${strategy.criteriaVersion}.`;
}
