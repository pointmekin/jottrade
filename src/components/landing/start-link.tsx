import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { useServerSetup } from "@/hooks/use-server-setup";
import { cn } from "@/lib/utils";

/** The one filled button of the page. A server with sign-up closed offers sign-in in its place. */
export function StartLink({
	className,
	isShort,
}: {
	className?: string;
	/** For the bar at the top, where "Sign in" stands next to it. */
	isShort?: boolean;
}) {
	const isSignUpClosed = useServerSetup()?.signUp === false;
	if (isSignUpClosed && isShort) return null;
	return (
		<Button
			asChild
			size={isShort ? "default" : "lg"}
			className={cn(!isShort && "h-12 px-5 text-base", className)}
		>
			{isSignUpClosed ? (
				<Link to="/sign-in">Sign in to your journal</Link>
			) : (
				<Link to="/sign-up">Start a journal</Link>
			)}
		</Button>
	);
}
