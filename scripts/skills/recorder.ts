import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

export type Call = { tool: string; result: string };

/**
 * Stands between the AI tool and JotTrade, and keeps each question and its answer. OpenCode asks the
 * tools from code, so its own events can hold a number that this code calculated.
 */
export async function startRecorder(target: string) {
	const calls: Call[] = [];
	const server = createServer(async (request, response) => {
		const chunks: Buffer[] = [];
		for await (const chunk of request) chunks.push(chunk);
		const body = Buffer.concat(chunks).toString();
		const { authorization = "", accept = "" } = request.headers;
		const version = request.headers["mcp-protocol-version"];
		const answer = await fetch(target, {
			method: request.method,
			headers: {
				authorization,
				accept,
				"content-type": "application/json",
				...(version && { "mcp-protocol-version": String(version) }),
			},
			body: body || undefined,
		});
		const text = await answer.text();
		const question = body ? JSON.parse(body) : {};
		if (question.method === "tools/call")
			calls.push({ tool: question.params.name, result: text });
		response.writeHead(answer.status, {
			"content-type": answer.headers.get("content-type") ?? "text/plain",
		});
		response.end(text);
	});
	await new Promise<void>((resolve) =>
		server.listen(0, "127.0.0.1", () => resolve()),
	);
	const { port } = server.address() as AddressInfo;
	return {
		address: `http://127.0.0.1:${port}/mcp`,
		calls,
		stop: () => server.close(),
	};
}
