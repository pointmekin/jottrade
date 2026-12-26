import { createFileRoute } from "@tanstack/react-router";
import { CatchUpPage } from "@/components/catch-up/catch-up-page";
import { pageTitle } from "@/lib/page-title";

export const Route = createFileRoute("/_authenticated/reviews_/catch-up")({
	head: pageTitle("Catch up"),
	component: CatchUpPage,
});
