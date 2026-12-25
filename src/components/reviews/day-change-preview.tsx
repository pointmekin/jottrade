import { useQuery } from "@tanstack/react-query";
import { authClient } from "@/lib/auth-client";
import { QueryKey } from "@/lib/query-keys";
import { plural } from "@/lib/risk-rule-format";
import { type DayClock, screenClock } from "@/lib/trading-day";
import { getDayChangePreview } from "@/server/reviewPreferenceActions";

type Preview = Awaited<ReturnType<typeof getDayChangePreview>>;

const screenDay = ({ timeZone, dayEndsAt }: DayClock) =>
	screenClock({ reviewTimezone: timeZone, dayEndsAt });

function movedText(moved: number, trades: number) {
	if (moved === 0)
		return "No trade counts on another day in Calendar, Trades and Insights.";
	const verb = moved === 1 ? "counts" : "count";
	return `${moved} of ${plural(trades, "trade")} ${verb} on another day in Calendar, Trades and Insights.`;
}

function changesOf(preview: Preview) {
	const { trades, movedTrades, drafts, finishedReviews, rulesVersion } =
		preview;
	return [
		movedText(movedTrades, trades),
		movedTrades > 0 &&
			"The total of all time stays the same. A shorter period can change at its first and last day.",
		rulesVersion &&
			`Your trading rules get version ${rulesVersion} with the new day. Checks from before the change stay as they are.`,
		drafts > 0 &&
			`${plural(drafts, "review draft")} ${drafts === 1 ? "uses" : "use"} the new day. The text is kept.`,
		finishedReviews > 0 &&
			`${plural(finishedReviews, "finished review")} ${finishedReviews === 1 ? "keeps" : "keep"} the day that you used then.`,
	].filter((text) => typeof text === "string");
}

/** What a new end of the day changes, before it is saved. */
export function DayChangePreview({
	portfolioId,
	saved,
	next,
}: {
	portfolioId: number;
	saved: DayClock;
	next: DayClock;
}) {
	const { data: session } = authClient.useSession();
	const input = {
		portfolioId,
		account: next,
		from: screenDay(saved),
		to: screenDay(next),
	};
	const preview = useQuery({
		queryKey: [QueryKey.DayChangePreview, session?.user.id, input],
		queryFn: () => getDayChangePreview({ data: input }),
	});
	return (
		<section
			aria-label="What changes"
			aria-live="polite"
			className="rounded-lg bg-secondary p-3 text-sm"
		>
			<h3 className="font-medium">When you save</h3>
			{preview.isPending && (
				<p className="mt-1 text-muted-foreground">Counting your trades...</p>
			)}
			{preview.isError && (
				<p className="mt-1">
					The changes could not be counted. You can still save.
				</p>
			)}
			{preview.data && (
				<ul className="mt-1 list-disc space-y-1 pl-4">
					{changesOf(preview.data).map((text) => (
						<li key={text}>{text}</li>
					))}
				</ul>
			)}
		</section>
	);
}
