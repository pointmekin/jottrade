import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { instanceOf, proofEnv } from "../../scripts/agent/instance";
import { checkTarget } from "../../scripts/db/target";

let folder: string;

beforeEach(() => {
	folder = realpathSync(mkdtempSync(join(tmpdir(), "proof-")));
	vi.stubEnv("JOTTRADE_PROOF_DIR", join(folder, "state"));
});

afterEach(() => {
	vi.unstubAllEnvs();
	rmSync(folder, { recursive: true, force: true });
});

describe("the proof instance", () => {
	it("replaces a remote database and real services from the environment", () => {
		vi.stubEnv("DATABASE_URL", "postgresql://u:p@db.invalid/neondb");
		vi.stubEnv("DATABASE_DRIVER", "neon");
		vi.stubEnv("GCP_BUCKET_NAME", "real-bucket");
		vi.stubEnv("GEMINI_API_KEY", "real-key");
		vi.stubEnv("JOTTRADE_DB_ALLOW_REMOTE_HOST", "db.invalid");

		const env = proofEnv(instanceOf(folder));

		expect(checkTarget(env)).toMatchObject({ ok: true, host: "127.0.0.1" });
		expect(env).toMatchObject({
			DATABASE_DRIVER: "pg",
			GCP_BUCKET_NAME: "",
			GEMINI_API_KEY: "",
			JOTTRADE_DB_ALLOW_REMOTE_HOST: "",
		});
	});

	it("keeps the secret between starts, so the saved sessions stay valid", () => {
		const instance = instanceOf(folder);
		expect(proofEnv(instance).BETTER_AUTH_SECRET).toBe(
			proofEnv(instance).BETTER_AUTH_SECRET,
		);
	});

	it("gives another checkout another database and folder", () => {
		const one = instanceOf(folder);
		const two = instanceOf(tmpdir());
		expect(one.database).not.toBe(two.database);
		expect(one.stateDir).not.toBe(two.stateDir);
	});
});
