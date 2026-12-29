import {
	createStartHandler,
	defaultStreamHandler,
} from "@tanstack/react-start/server";
import { lowerScriptPriority } from "@/lib/landing-html";

const isLanding = (request: Request) => new URL(request.url).pathname === "/";

/**
 * The landing page holds its styles, so a first visit paints without a second request. The other
 * pages link the file, which the browser keeps between visits.
 */
const handle = createStartHandler({
	handler: defaultStreamHandler,
	inlineCss: ({ request }) => isLanding(request),
});

const fetch: typeof handle = async (request, options) => {
	const response = await handle(request, options);
	if (!isLanding(request) || !response.body) return response;
	return new Response(lowerScriptPriority(await response.text()), response);
};

export default { fetch };
