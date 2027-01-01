import { AccountRequired } from "@/components/account/account-required";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { type CatchUpScope, useCatchUpRound } from "@/hooks/use-catch-up";
import { authClient } from "@/lib/auth-client";
import { CatchUpBar } from "./catch-up-bar";
import { CatchUpDeck, DECK_CLASS, STAGE_CLASS } from "./catch-up-deck";
import { CatchUpFoot, OfflineNote } from "./catch-up-foot";

/** The card without its words, so nothing moves when they come. */
const DeckSkeleton = () => (
	<div className={DECK_CLASS} aria-busy="true">
		<CatchUpBar />
		<main className={STAGE_CLASS}>
			<output className="sr-only">Loading your trades</output>
			<div className="flex h-full flex-col gap-3.5 rounded-lg border border-edge bg-card p-4">
				<Skeleton className="h-6 w-24" />
				<Skeleton className="h-8 w-36" />
				<Skeleton className="max-h-[300px] flex-1" />
				<Skeleton className="h-10 w-full" />
				<Skeleton className="h-11 w-full" />
			</div>
		</main>
		<CatchUpFoot>
			<OfflineNote />
			<div className="grid grid-cols-[1fr_1.5fr] gap-2">
				<Skeleton className="h-12" />
				<Skeleton className="h-12" />
			</div>
		</CatchUpFoot>
	</div>
);

function CatchUpOfAccount({ scope }: { scope: CatchUpScope }) {
	const { query, round } = useCatchUpRound(scope);
	if (query.data)
		return (
			<CatchUpDeck
				key={round.id}
				scope={scope}
				data={query.data}
				loadedAt={query.dataUpdatedAt}
				round={round}
			/>
		);
	if (!query.isError) return <DeckSkeleton />;
	return (
		<div className={DECK_CLASS}>
			<CatchUpBar />
			<main
				role="alert"
				className="w-full max-w-[552px] space-y-3 self-center px-4 text-sm"
			>
				<h1 tabIndex={-1} className="text-2xl font-medium outline-none">
					Catch up
				</h1>
				<p>Your trades did not load. Check your connection, then try again.</p>
				<Button variant="outline" onClick={() => query.refetch()}>
					Try again
				</Button>
			</main>
		</div>
	);
}

/** Goes through the trades without a review, one at a time. */
export function CatchUpPage() {
	const { data: session } = authClient.useSession();
	const userId = session?.user.id;
	return (
		<AccountRequired
			reason="A review belongs to one account."
			className="mx-auto max-w-[552px] px-4 pt-16"
		>
			{(account) =>
				userId ? (
					<CatchUpOfAccount
						key={account.id}
						scope={{ userId, portfolioId: account.id }}
					/>
				) : (
					<DeckSkeleton />
				)
			}
		</AccountRequired>
	);
}
