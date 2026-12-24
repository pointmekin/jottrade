import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

/** Loading and failure of one Insights request. */
export function InsightQuery<T>({
	query,
	name,
	loading,
	children,
}: {
	query: Pick<
		UseQueryResult<T>,
		"data" | "isError" | "isPending" | "refetch" | "isFetching"
	>;
	/** What did not load, in the middle of a sentence. */
	name: string;
	/** Has the size of the part that loads. */
	loading?: ReactNode;
	children: (data: T) => ReactNode;
}) {
	if (query.data !== undefined) return children(query.data);
	if (query.isError)
		return (
			<p role="alert" className="flex flex-wrap items-center gap-2 text-sm">
				Your {name} did not load.
				<Button
					variant="outline"
					size="sm"
					disabled={query.isFetching}
					onClick={() => query.refetch()}
				>
					Try again
				</Button>
			</p>
		);
	return (
		<div className="space-y-4">
			<output className="sr-only">Loading your {name}</output>
			{loading ?? (
				<>
					<Skeleton className="h-5 w-48" />
					<Skeleton className="h-40 w-full" />
					<Skeleton className="h-40 w-full" />
				</>
			)}
		</div>
	);
}
