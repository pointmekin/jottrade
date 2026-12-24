import type { ComponentProps } from "react";
import { InsightQuery } from "@/components/insights/insight-query";
import { Button } from "@/components/ui/button";

/** One part of Home. It fails alone, and says when an old answer could not be refreshed. */
export function HomeQuery<T>(props: ComponentProps<typeof InsightQuery<T>>) {
	const { query, name } = props;
	const isOutdated = query.isError && query.data !== undefined;
	return (
		<>
			<InsightQuery {...props} />
			{isOutdated && (
				<p role="alert" className="mt-1 text-sm text-warning">
					Your {name} did not refresh and can be out of date.{" "}
					<Button
						variant="link"
						className="h-auto px-0 pointer-coarse:h-auto pointer-coarse:px-0"
						aria-disabled={query.isFetching}
						onClick={() => query.refetch()}
					>
						Try again
					</Button>
				</p>
			)}
		</>
	);
}
