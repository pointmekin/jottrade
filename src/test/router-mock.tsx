// Stands in for `@tanstack/react-router` in component tests:
// vi.mock("@tanstack/react-router", () => import("./router-mock"));
import type { ReactNode } from "react";
import { vi } from "vitest";

export const navigate = vi.fn();
const current: { search: Record<string, unknown> } = { search: {} };

const place = {
	location: { pathname: "/home", search: {} as Record<string, unknown> },
};
export const useLocation = () => place.location;
/** The page under test. */
export const setLocation = (
	pathname: string,
	search: Record<string, unknown> = {},
) => {
	place.location = { pathname, search };
};

/** The search params of the page under test. */
export const setSearch = (search: Record<string, unknown>) => {
	current.search = search;
};

export const useNavigate = () => navigate;
/** No navigation is on hold. */
export const useBlocker = () => ({ status: "idle" });
export const useSearch = () => current.search;

export function Link({
	to,
	search = {},
	params = {},
	children,
	...props
}: {
	to: string;
	search?: Record<string, unknown>;
	params?: Record<string, string>;
	children: ReactNode;
}) {
	const query = new URLSearchParams(
		Object.entries(search)
			.filter(([, value]) => value !== undefined)
			.map(([key, value]) => [key, String(value)]),
	);
	const path = to.replace(/\$(\w+)/g, (_, name: string) => params[name]);
	return (
		<a href={query.size ? `${path}?${query}` : path} {...props}>
			{children}
		</a>
	);
}
