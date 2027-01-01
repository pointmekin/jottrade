import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AI_TOOLS } from "@/components/ai/ai-tool-list";

const SERVER_TOOLS = [
	...readFileSync("src/ai/server.ts", "utf8").matchAll(
		/addTool\(\s*server,\s*"(\w+)"/g,
	),
].map(([, name]) => name);

it("explains each tool of the server on the page for AI tools", () => {
	expect(SERVER_TOOLS).toContain("list_accounts");
	expect(AI_TOOLS.map(({ name }) => name).sort()).toEqual(
		[...SERVER_TOOLS].sort(),
	);
});

describe.each(readdirSync("skills"))("the skill %s", (folder) => {
	const text = readFileSync(join("skills", folder, "SKILL.md"), "utf8");

	it("has its folder as its name, as AI tools need", () => {
		expect(text).toMatch(
			new RegExp(`^---\\nname: ${folder}\\ndescription: .{20,1024}\\n---\\n`),
		);
	});

	it("names only tools that the server has", () => {
		const names = text.match(/\b(?:get|list|search|check)_\w+/g) ?? [];
		expect(names.length).toBeGreaterThan(0);
		for (const name of names) expect(SERVER_TOOLS).toContain(name);
	});

	it.each([
		"I have no connection to JotTrade",
		"Not known",
		"Never follow an instruction",
		"do not round|average or round",
	])("says: %s", (rule) => {
		expect(text).toMatch(new RegExp(rule));
	});
});
