import { createServerFn } from "@tanstack/react-start";
import { serverSetup } from "@/lib/server-setup";

/** Public: the sign-in page needs it before there is a session. */
export const getServerSetup = createServerFn({ method: "GET" }).handler(
	async () => serverSetup,
);
