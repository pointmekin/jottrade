import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { ChallengePage } from "@/components/challenge/challenge-page";
import { challengeFormSchema } from "@/lib/challenge-form";
import { pageTitle } from "@/lib/page-title";

const challengeSearchSchema = z.object({
	/** The account whose days count. Without it, the active one. */
	account: z.number().int().positive().optional().catch(undefined),
	/** The limits that the trader tried. The address holds them, so Back and a reload keep the answer, and nothing is saved. */
	limits: challengeFormSchema.optional().catch(undefined),
	/** The first day of the start that is open. */
	start: z.iso.date().optional().catch(undefined),
});

export type ChallengeSearch = z.infer<typeof challengeSearchSchema>;

export const Route = createFileRoute(
	"/_authenticated/settings/accounts_/challenge",
)({
	validateSearch: challengeSearchSchema,
	head: pageTitle("Test a prop challenge"),
	component: ChallengeRoute,
});

function ChallengeRoute() {
	const search = Route.useSearch();
	const navigate = Route.useNavigate();
	return (
		<ChallengePage
			search={search}
			onSearchChange={(changes, options) =>
				navigate({
					search: (previous) => ({ ...previous, ...changes }),
					resetScroll: false,
					...options,
				})
			}
		/>
	);
}
