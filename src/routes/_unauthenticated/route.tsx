import { createFileRoute } from "@tanstack/react-router";
import { serverSetupQuery } from "@/hooks/use-server-setup";
import { NO_FRAME } from "@/lib/ai-connection";

export const Route = createFileRoute("/_unauthenticated")({
	// With a session, the sign-in page goes on to /connect in the same document.
	headers: () => NO_FRAME,
	// The pages wait for the answer, so the form does not move. They read it from the
	// loader, because a sign-out clears the query cache while the sign-in page is open.
	// Without an answer, the email form must still open.
	loader: ({ context }) =>
		context.queryClient.ensureQueryData(serverSetupQuery).catch(() => null),
});
