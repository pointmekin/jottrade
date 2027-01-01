// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import type { ComponentProps, ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { ReviewPromiseAnswer } from "@/components/reviews/review-promise";
import { ReviewKind } from "@/lib/review";

vi.mock("@tanstack/react-router", () => ({
	Link: ({ children }: { children: ReactNode }) => (
		<a href="/reviews">{children}</a>
	),
}));
afterEach(cleanup);

type Props = ComponentProps<typeof ReviewPromiseAnswer>;
const promiseOf = (date: number, kept: boolean | null) => ({
	reviewId: date,
	kind: ReviewKind.Daily,
	start: `2026-10-0${date}`,
	endExclusive: `2026-10-0${date + 1}`,
	text: `Promise ${date}`,
	kept,
});
const review = {
	commitmentKept: true,
	promiseHistory: {
		current: promiseOf(5, null),
		isOtherAnswerLater: false,
		earlier: [promiseOf(4, true), promiseOf(3, false), promiseOf(2, true)],
		promisedBefore: [],
	},
} as unknown as Props["review"];

const panel = (answer: object) => (
	<ReviewPromiseAnswer
		review={review}
		promise={{
			reviewId: 5,
			text: "Promise 5",
			kind: ReviewKind.Daily,
			periodStart: "2026-10-05",
			periodEndExclusive: "2026-10-06",
		}}
		portfolioId={1}
		isComplete={false}
		answer={answer as Props["answer"]}
	/>
);
const line = () => screen.getByText(/^You kept/).textContent;

it("changes the count while the undo still waits for the server", () => {
	const { rerender } = render(panel({ isPending: false }));
	expect(line()).toBe("You kept 3 of your last 4 daily promises.");
	// The review still has the old answer. Only the undo is on its way.
	rerender(panel({ isPending: true, variables: { kept: null } }));
	expect(line()).toBe("You kept 2 of your last 3 daily promises.");
	expect(
		screen.getByRole<HTMLButtonElement>("button", { name: "Kept it" }).disabled,
	).toBe(true);
});
