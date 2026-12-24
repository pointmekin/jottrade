import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/insights/")({
	beforeLoad: ({ location }) => {
		throw redirect({
			to: "/insights/performance",
			search: location.search,
			replace: true,
		});
	},
});
