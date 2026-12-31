/**
 * Runs the built app of one checkout next to local copies of the broker APIs,
 * until it gets SIGTERM. `npm run proof -- up` starts it in the background.
 */
import { spawn } from "node:child_process";
import { sampleBinance, startFakeBinance } from "../verify/fake-binance";
import { sampleAccount, startFakeExness } from "../verify/fake-exness";
import { SERVER_ENTRY } from "./build";
import { instanceOf, proofEnv } from "./instance";

const instance = instanceOf(process.argv[2], Number(process.env.PORT));
const exness = await startFakeExness(sampleAccount());
const binance = await startFakeBinance(sampleBinance());

const app = spawn(process.execPath, [SERVER_ENTRY], {
	cwd: instance.root,
	stdio: "inherit",
	env: {
		...proofEnv(instance),
		NODE_ENV: "production",
		HOST: "127.0.0.1",
		EXNESS_API_URL: exness.url,
		BINANCE_API_URL: binance.url,
	},
});
app.once("close", (code) => process.exit(code ?? 0));
for (const signal of ["SIGINT", "SIGTERM"] as const)
	process.on(signal, () => app.kill(signal));
