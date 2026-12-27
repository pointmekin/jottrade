import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

/** Accepts every email and sends nothing, so a test never calls the real Resend. */
export async function startFakeResend() {
	const server = createServer((request, response) => {
		request.resume();
		response
			.writeHead(200, { "content-type": "application/json" })
			.end(JSON.stringify({ id: "fake-email" }));
	});
	await new Promise<void>((resolve) =>
		server.listen(0, "127.0.0.1", () => resolve()),
	);
	const { port } = server.address() as AddressInfo;
	return {
		url: `http://127.0.0.1:${port}/emails`,
		stop: () => {
			server.closeAllConnections();
			server.close();
		},
	};
}
