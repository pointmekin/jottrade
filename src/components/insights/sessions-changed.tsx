import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import {
	useDismissSessionChange,
	useTradingSessions,
} from "@/hooks/use-trading-sessions";
import { sessionsText } from "@/lib/trading-session";

/** Shows until the trader presses "Got it" or saves a list. Only a trader from before the change gets it. */
export function SessionsChanged() {
	const { data } = useTradingSessions();
	const dismiss = useDismissSessionChange();
	if (!data?.isChangeUnseen) return null;
	return (
		<section
			aria-label="Your sessions changed"
			className="max-w-3xl space-y-2 rounded-md bg-field p-4 text-sm"
		>
			<p className="font-medium">
				Your sessions now follow the clock of each city
			</p>
			<p>
				They move with daylight saving time, so some trades are in another
				session than before.
			</p>
			<p className="text-muted-foreground">
				{`Now: ${sessionsText(data.sessions)}. All other times are in Other.`}
			</p>
			<p className="text-muted-foreground">
				Before, in UTC on every day: Asia 00:00 to 08:00, London 08:00 to 13:00,
				New York 13:00 to 21:00.
			</p>
			<div className="flex flex-wrap gap-2 pt-1">
				<Button
					variant="outline"
					disabled={dismiss.isPending}
					onClick={() => dismiss.mutate()}
				>
					Got it
				</Button>
				<Button variant="ghost" asChild>
					<Link to="/settings/sessions">Change your sessions</Link>
				</Button>
			</div>
			{dismiss.isError && (
				<p role="alert" className="text-warning">
					This was not saved. Try again.
				</p>
			)}
		</section>
	);
}
