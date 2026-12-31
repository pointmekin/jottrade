import { describe, expect, it } from "vitest";
import { framesOf, parseShotList } from "../../scripts/agent/shots";

const list = (shot: object, rest: object = {}) =>
	JSON.stringify({
		name: "log-trade",
		shots: [{ name: "home", path: "/home", user: "alice", ...shot }],
		...rest,
	});

describe("the shots file", () => {
	it("makes one picture for each size and theme", () => {
		const frames = framesOf(
			parseShotList(
				list({ viewports: ["desktop", "phone"], themes: ["dark", "light"] }),
			),
		);
		expect(frames.map(({ id }) => id)).toEqual([
			"home-desktop-dark",
			"home-desktop-light",
			"home-phone-dark",
			"home-phone-light",
		]);
	});

	it("takes one dark desktop picture by default", () => {
		expect(framesOf(parseShotList(list({}))).map(({ id }) => id)).toEqual([
			"home-desktop-dark",
		]);
	});

	it("uses the same steps on the base, unless the shot names others", () => {
		const press = [{ press: "n" }];
		const click = [{ click: { role: "button", name: "New trade" } }];
		const [same] = framesOf(parseShotList(list({ steps: press })));
		const [other] = framesOf(
			parseShotList(list({ steps: press, baseSteps: click })),
		);
		expect(same.baseSteps).toEqual(press);
		expect(other.baseSteps).toEqual(click);
	});

	it.each([
		["a misspelled field", list({ viewport: "phone" })],
		["a target with no handle", list({ steps: [{ click: { name: "Save" } }] })],
		[
			"a target with two handles",
			list({ steps: [{ click: { role: "button", text: "Save" } }] }),
		],
		["an unknown step", list({ steps: [{ tap: { text: "Save" } }] })],
		["a name that is not safe in a file name", list({ name: "../home" })],
		["an address of another site", list({ path: "https://example.com" })],
		["no shots", list({}, { shots: [] })],
	])("refuses %s", (_, source) => {
		expect(() => parseShotList(source)).toThrow("The shots file is not valid.");
	});

	it("refuses two shots with one name, because one picture would replace the other", () => {
		const shot = { name: "home", path: "/home", user: "alice" };
		expect(() => parseShotList(list({}, { shots: [shot, shot] }))).toThrow(
			"Two shots have the same name.",
		);
	});
});
