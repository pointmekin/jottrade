// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ResultChart } from "@/components/home/result-chart";
import { LineUnit, linePoints } from "@/lib/result-line";

afterEach(cleanup);

const show = (values: number[]) => {
	const curve = values.map((balance, index) => ({
		date: `2026-09-0${index + 1}`,
		balance,
		performance: balance,
	}));
	const money = (value: number) => `$${value}`;
	render(
		<ResultChart
			label="Result"
			points={linePoints(curve, [], LineUnit.Money)}
			format={money}
			axisFormat={money}
			hasZero
			isNotesOn={false}
			isDropOn={false}
		/>,
	);
};

describe("the labels of the result chart", () => {
	it("drops a highest step that would cover the zero label", () => {
		show([1, -700]);
		expect(screen.queryByText("$1")).toBeNull();
		expect(screen.getByText("0")).toBeTruthy();
		expect(screen.getByText("$-700")).toBeTruthy();
	});

	it("shows the highest step when there is room", () => {
		show([500, -700]);
		expect(screen.getByText("$500")).toBeTruthy();
		expect(screen.getByText("0")).toBeTruthy();
	});
});
