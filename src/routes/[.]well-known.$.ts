import { createFileRoute } from "@tanstack/react-router";
import { auth } from "@/lib/auth";

/** Better Auth tells an AI tool here how to sign in. Without AI connections, each address is a 404. */
export const Route = createFileRoute("/.well-known/$")({
	server: { handlers: { GET: ({ request }) => auth.handler(request) } },
});
