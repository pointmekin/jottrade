import { Link } from "@tanstack/react-router";
import { SectionHeading } from "@/components/section-heading";
import { Button } from "@/components/ui/button";

/** The way in from Settings, Accounts. It works with and without a prop account. */
export function ChallengeOffer() {
	return (
		<div className="space-y-2 rounded-lg bg-card p-4">
			<SectionHeading title="Prop challenge" />
			<div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
				<p className="min-w-0 flex-1 basis-72 text-sm text-muted-foreground">
					See how the limits of a challenge go on the trading days that you
					already have. It changes no account, rule or trade.
				</p>
				<Button asChild variant="outline">
					<Link to="/settings/accounts/challenge">
						Try limits on your past trades
					</Link>
				</Button>
			</div>
		</div>
	);
}
