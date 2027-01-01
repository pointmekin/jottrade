import { createFileRoute } from "@tanstack/react-router";
import { handleMcp } from "@/ai/handler";

const handle = ({ request }: { request: Request }) => handleMcp(request);

/** The address for AI tools. It is not below /api/, because robots.txt asks automatic tools to stay out of it. */
export const Route = createFileRoute("/mcp")({
	server: { handlers: { GET: handle, POST: handle, DELETE: handle } },
});
