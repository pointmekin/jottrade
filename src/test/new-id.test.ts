import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { newId } from "@/lib/new-id";

afterEach(() => vi.unstubAllGlobals());

describe("newId", () => {
	it("makes different UUIDs without crypto.randomUUID, as on a plain HTTP page", () => {
		vi.stubGlobal("crypto", {
			getRandomValues: crypto.getRandomValues.bind(crypto),
		});
		const ids = Array.from({ length: 200 }, newId);
		for (const id of ids) expect(z.uuidv4().safeParse(id).success).toBe(true);
		expect(new Set(ids).size).toBe(ids.length);
	});
});
