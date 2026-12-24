import { Skeleton } from "@/components/ui/skeleton";

const QUEUE_ROWS = ["one", "two", "three", "four"];
const TRADES = ["one", "two"];

export function QueueRowsSkeleton() {
	return (
		<ul className="divide-y divide-border" aria-hidden="true">
			{QUEUE_ROWS.map((key) => (
				<li key={key} className="flex items-center justify-between py-3">
					<Skeleton className="h-4 w-32" />
					<Skeleton className="h-4 w-20" />
				</li>
			))}
		</ul>
	);
}

/** Mirrors the loaded review, so nothing moves when data arrives. */
export function ReviewsSkeleton() {
	return (
		<output
			aria-busy="true"
			aria-label="Loading review"
			className="mx-auto block w-full max-w-[39rem]"
		>
			<Skeleton className="h-[18px] w-40" />
			<div className="mt-6 space-y-7">
				<div className="space-y-2">
					<Skeleton className="h-[18px] w-32" />
					<Skeleton className="h-9 w-full" />
				</div>
				<div className="space-y-6">
					{TRADES.map((key) => (
						<div key={key} className="space-y-2">
							<Skeleton className="h-[18px] w-48" />
							<Skeleton className="h-9 w-full" />
						</div>
					))}
				</div>
				<div className="space-y-2">
					<Skeleton className="h-[18px] w-56" />
					<Skeleton className="h-14 w-full" />
				</div>
			</div>
		</output>
	);
}
