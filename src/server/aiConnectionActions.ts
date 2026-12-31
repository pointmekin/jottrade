import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { endConnection, listConnections } from "@/ai/connections";
import {
	allowConnection,
	readConnectRequest,
	refuseConnection,
} from "@/ai/consent";
import { mcpAddress } from "@/ai/settings";
import { connectChoiceSchema, connectRequestSchema } from "@/lib/ai-connection";
import { serverSetup } from "@/lib/server-setup";
import { authMiddleware } from "./auth-middleware";

/** Null when this server has no AI connections. */
export const getAiConnections = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.handler(async ({ context }) =>
		serverSetup.aiConnections
			? {
					address: mcpAddress(),
					connections: await listConnections(context.userId),
				}
			: null,
	);

export const endAiConnection = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(z.object({ id: z.uuid() }))
	.handler(async ({ data, context }) => {
		if (!(await endConnection(context.userId, data.id)))
			throw new Error("This connection is not there any more.");
		return { success: true };
	});

export const getConnectRequest = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(connectRequestSchema)
	.handler(({ data, context }) =>
		readConnectRequest(context.userId, data.request),
	);

export const allowAiConnection = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(connectChoiceSchema)
	.handler(async ({ data, context }) => ({
		url: await allowConnection(context.userId, data),
	}));

export const refuseAiConnection = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(connectRequestSchema)
	.handler(async ({ data }) => ({ url: await refuseConnection(data.request) }));
