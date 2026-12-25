import { Skeleton } from "@/components/ui/skeleton";

const QUEUE_ROWS = ["one", "two", "three", "four"];
const PANELS = ["trades", "text"];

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
			className="mx-auto mt-2 block w-full max-w-[54rem] space-y-4"
		>
			<Skeleton className="h-40 w-full rounded-lg" />
			{PANELS.map((key) => (
				<Skeleton key={key} className="h-80 w-full rounded-lg" />
			))}
			<Skeleton className="h-20 w-full rounded-lg" />
		</output>
	);
}
