import { describe, expect, it } from "vitest";
import {
	connectRequestSchema,
	decodeRequest,
	encodeRequest,
	returnPlace,
	toolName,
} from "@/lib/ai-connection";

const SITE = "https://tool.example/oauth/client.json";

describe("the request of an AI tool", () => {
	it("keeps each character of the query, in a value that is safe in an address", () => {
		const query =
			"client_id=https%3A%2F%2Ftool.example&state=1e5&scope=a+b&sig=x%2By%2Fz%3D&state=%E0%B8%81";
		const request = encodeRequest(query);
		expect(connectRequestSchema.safeParse({ request }).success).toBe(true);
		expect(decodeRequest(request)).toBe(query);
	});

	it("reads a broken value as nothing", () => {
		expect(decodeRequest("a")).toBe("");
		expect(connectRequestSchema.safeParse({ request: "a b" }).success).toBe(
			false,
		);
	});
});

describe("the name of an AI tool", () => {
	it.each([
		["Claude Code", "Claude Code"],
		[" Cla\u202Eude\n ", "Claude"],
		["x".repeat(80), "x".repeat(60)],
		["\u200B", "tool.example"],
		[null, "tool.example"],
	])("shows %j as %j", (name, shown) => {
		expect(toolName(name, SITE)).toBe(shown);
	});
});

describe("the place of the answer", () => {
	it.each([
		["http://127.0.0.1:4999/callback", "an app on this computer"],
		["http://localhost:4999/callback", "an app on this computer"],
		["https://claude.ai/api/mcp/auth_callback", "claude.ai"],
		["http://localhost.thief.example/", "localhost.thief.example"],
		["cursor://callback", "an app on this device (cursor)"],
		["", "an unknown address"],
	])("reads %j as %j", (address, place) => {
		expect(returnPlace(address)).toBe(place);
	});
});
