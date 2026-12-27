// @vitest-environment jsdom

import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	session: { data: null as object | null, isPending: false },
	social: vi.fn(),
	signInEmail: vi.fn(),
	getSession: vi.fn(),
	navigate: vi.fn(),
	search: {} as { next?: string },
	hydrated: true,
	setup: { google: true } as { google: boolean; signUp?: boolean } | null,
	removeQueries: vi.fn(),
	signUpEmail: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
	createFileRoute: () => (options: object) => ({ options }),
	redirect: vi.fn(),
	useSearch: () => mocks.search,
	useLoaderData: () => mocks.setup,
	useHydrated: () => mocks.hydrated,
	useRouter: () => ({ navigate: mocks.navigate }),
	Link: ({ to, children }: { to: string; children: ReactNode }) => (
		<a href={to}>{children}</a>
	),
}));

vi.mock("@/server/setupActions", () => ({ getServerSetup: vi.fn() }));

vi.mock("@tanstack/react-query", async (original) => ({
	...(await original<typeof import("@tanstack/react-query")>()),
	useQueryClient: () => ({ removeQueries: mocks.removeQueries }),
	useQuery: () => ({ data: mocks.setup ?? undefined }),
}));

vi.mock("@/lib/auth-client", () => ({
	authClient: {
		useSession: () => mocks.session,
		getSession: mocks.getSession,
		signIn: { social: mocks.social, email: mocks.signInEmail },
		signUp: { email: mocks.signUpEmail },
	},
}));

type Page = {
	options: { component: () => ReactNode; beforeLoad?: () => Promise<void> };
};
const SignIn = (
	(await import("@/routes/_unauthenticated/sign-in")).Route as unknown as Page
).options.component;
const Landing = ((await import("@/routes/index")).Route as unknown as Page)
	.options.component;
const signUpRoute = (
	(await import("@/routes/_unauthenticated/sign-up")).Route as unknown as Page
).options;
const SignUp = signUpRoute.component;

const { SESSION_CHECK_LIMIT_MS } = await import(
	"@/components/auth/use-auth-status"
);

const GOOGLE_BUTTON = /Sign in with Google|Redirecting to Google/;

function isDisabled(element: HTMLElement) {
	return element.matches(":disabled");
}

function pendingPromise() {
	return new Promise<never>(() => {});
}

beforeEach(() => {
	mocks.session.data = null;
	mocks.session.isPending = false;
	mocks.search = {};
	mocks.hydrated = true;
	mocks.setup = { google: true };
});

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

describe("a server without Google", () => {
	it.each([
		["sign-in", SignIn, { google: false }],
		["sign-up", SignUp, { google: false }],
		["sign-in with no answer", SignIn, null],
	])("shows only the email form on %s", (_, Page, setup) => {
		mocks.setup = setup;
		const html = document.createElement("div");
		html.innerHTML = renderToString(<Page />);

		expect(within(html).getByLabelText("Email")).toBeDefined();
		expect(html.textContent).not.toMatch(/Google|or with email/);
	});
});

describe("sign-up closed", () => {
	const linkTargets = () =>
		screen.getAllByRole("link").map((link) => link.getAttribute("href"));

	it("says so on the sign-up page, with a way to sign in and no form", () => {
		mocks.setup = { google: true, signUp: false };
		render(<SignUp />);

		expect(screen.getByText("Sign-up is closed on this server.")).toBeDefined();
		expect(screen.getByRole("link", { name: "Sign in" })).toBeDefined();
		expect(screen.queryByRole("textbox")).toBeNull();
		expect(screen.queryByRole("button")).toBeNull();
	});

	it.each([
		["sign-in", SignIn],
		["landing", Landing],
	])("has no link to sign-up on the %s page", (_, Page) => {
		mocks.setup = { google: true, signUp: false };
		render(<Page />);
		expect(linkTargets()).not.toContain("/sign-up");
	});

	it.each([
		["sign-in", SignIn, { google: true, signUp: true }],
		["landing", Landing, { google: true, signUp: true }],
		["sign-in with no answer", SignIn, null],
		["landing with no answer", Landing, null],
	])("has the link when it is open: %s", (_, Page, setup) => {
		mocks.setup = setup;
		render(<Page />);
		expect(linkTargets()).toContain("/sign-up");
	});
});

describe("Google button", () => {
	it("shows a busy state and locks the form while it redirects", async () => {
		mocks.social.mockReturnValue(pendingPromise());
		render(<SignIn />);

		fireEvent.click(screen.getByRole("button", { name: GOOGLE_BUTTON }));

		const button = await screen.findByRole("button", {
			name: "Redirecting to Google…",
		});
		expect(button).toHaveProperty("disabled", true);
		expect(button.getAttribute("aria-busy")).toBe("true");
		expect(screen.getByRole("status").textContent).toBe(
			"Redirecting to Google",
		);
		expect(isDisabled(screen.getByLabelText("Email"))).toBe(true);
		expect(isDisabled(screen.getByRole("button", { name: "Sign in" }))).toBe(
			true,
		);
		expect(mocks.social).toHaveBeenCalledWith({
			provider: "google",
			callbackURL: "/home",
		});
	});

	it("shows the error and unlocks the page when Google cannot start", async () => {
		mocks.social.mockResolvedValue({ error: { message: "Provider is off" } });
		render(<SignIn />);

		fireEvent.click(screen.getByRole("button", { name: GOOGLE_BUTTON }));

		expect((await screen.findByRole("alert")).textContent).toBe(
			"Provider is off",
		);
		expect(
			isDisabled(screen.getByRole("button", { name: "Sign in with Google" })),
		).toBe(false);
		expect(isDisabled(screen.getByLabelText("Email"))).toBe(false);
	});

	it("shows a message when the request throws", async () => {
		mocks.social.mockRejectedValue(new Error("offline"));
		render(<SignUp />);

		fireEvent.click(
			screen.getByRole("button", { name: /Sign up with Google|Redirecting/ }),
		);

		expect((await screen.findByRole("alert")).textContent).toMatch(
			/Couldn't reach Google/,
		);
	});

	it("is locked while the email form submits", async () => {
		mocks.signInEmail.mockReturnValue(pendingPromise());
		render(<SignIn />);
		fireEvent.change(screen.getByLabelText("Email"), {
			target: { value: "a@b.co" },
		});
		fireEvent.change(screen.getByLabelText("Password"), {
			target: { value: "password123" },
		});

		fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

		await waitFor(() =>
			expect(
				isDisabled(screen.getByRole("button", { name: "Signing in…" })),
			).toBe(true),
		);
		expect(
			isDisabled(screen.getByRole("button", { name: "Sign in with Google" })),
		).toBe(true);
	});

	it("resets when the browser restores the page from its cache", async () => {
		mocks.social.mockReturnValue(pendingPromise());
		render(<SignIn />);
		fireEvent.click(screen.getByRole("button", { name: GOOGLE_BUTTON }));
		await screen.findByRole("button", { name: "Redirecting to Google…" });

		act(() => {
			window.dispatchEvent(
				Object.assign(new Event("pageshow"), { persisted: true }),
			);
		});

		expect(
			isDisabled(screen.getByRole("button", { name: "Sign in with Google" })),
		).toBe(false);
	});
});

describe("return address", () => {
	it("opens the page that was asked for when there is a session", () => {
		mocks.session.data = {};
		mocks.search = { next: "/trades?symbol=GBPUSD" };
		render(<SignIn />);

		expect(mocks.navigate).toHaveBeenCalledWith({
			href: "/trades?symbol=GBPUSD",
		});
	});

	it("gives Google the full address of that page", async () => {
		mocks.social.mockReturnValue(pendingPromise());
		mocks.search = { next: "/calendar" };
		render(<SignIn />);

		fireEvent.click(screen.getByRole("button", { name: GOOGLE_BUTTON }));

		expect(mocks.social).toHaveBeenCalledWith({
			provider: "google",
			callbackURL: `${window.location.origin}/calendar`,
		});
	});
});

describe("session check", () => {
	it.each([
		["sign-in", SignIn, /^Sign (in|in with Google)$/],
		["sign-up", SignUp, /^(Create account|Sign up with Google)$/],
	])(
		"puts the %s form in the HTML, with buttons that wait for hydration",
		(_, Page, name) => {
			mocks.session.isPending = true;
			mocks.hydrated = false;
			const html = document.createElement("div");
			html.innerHTML = renderToString(<Page />);

			const page = within(html);
			expect(isDisabled(page.getByLabelText("Email"))).toBe(false);
			expect(isDisabled(page.getByLabelText("Password"))).toBe(false);
			const buttons = page.getAllByRole("button", { name });
			expect(buttons).toHaveLength(2);
			expect(buttons.every(isDisabled)).toBe(true);
		},
	);

	it("keeps the text that the visitor typed before hydration", async () => {
		mocks.session.isPending = true;
		const container = document.body.appendChild(document.createElement("div"));
		container.innerHTML = renderToString(<SignIn />);
		const email = within(container).getByLabelText("Email");
		(email as HTMLInputElement).value = "a@b.co";

		const view = render(<SignIn />, { container, hydrate: true });
		mocks.session.isPending = false;
		view.rerender(<SignIn />);
		expect(email).toHaveProperty("value", "a@b.co");

		mocks.signInEmail.mockReturnValue(pendingPromise());
		fireEvent.change(screen.getByLabelText("Password"), {
			target: { value: "password123" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
		expect(mocks.signInEmail.mock.calls[0][0]).toEqual({
			email: "a@b.co",
			password: "password123",
		});
	});

	it.each([
		["sign-in", SignIn, /^Sign (in|in with Google)$/],
		["sign-up", SignUp, /^(Create account|Sign up with Google)$/],
	])(
		"locks the %s buttons until the session check ends, then keeps them open",
		(_, Page, name) => {
			mocks.session.isPending = true;
			const view = render(<Page />);
			const buttons = screen.getAllByRole("button", { name });
			expect(buttons).toHaveLength(2);
			expect(buttons.every(isDisabled)).toBe(true);
			expect(isDisabled(screen.getByLabelText("Email"))).toBe(false);

			mocks.session.isPending = false;
			view.rerender(<Page />);
			expect(buttons.some(isDisabled)).toBe(false);

			// A return to the tab checks the session again.
			mocks.session.isPending = true;
			view.rerender(<Page />);
			expect(buttons.some(isDisabled)).toBe(false);
		},
	);

	it("opens the buttons when the session check never answers", () => {
		vi.useFakeTimers();
		mocks.session.isPending = true;
		render(<SignUp />);
		const submit = screen.getByRole("button", { name: "Create account" });

		act(() => vi.advanceTimersByTime(SESSION_CHECK_LIMIT_MS - 1));
		expect(isDisabled(submit)).toBe(true);
		act(() => vi.advanceTimersByTime(1));
		expect(isDisabled(submit)).toBe(false);
		vi.useRealTimers();
	});

	it("shows placeholders to a signed-in visitor until the app opens", () => {
		mocks.session.data = {};
		render(<SignIn />);

		expect(screen.queryByLabelText("Email")).toBeNull();
		expect(screen.getByRole("status").textContent).toBe(
			"Checking your session",
		);
	});
});

describe("sign-up form", () => {
	it("asks for the session in the browser, not on the server", async () => {
		mocks.getSession.mockResolvedValue({ data: null });
		vi.stubGlobal("window", undefined);
		await signUpRoute.beforeLoad?.();
		vi.unstubAllGlobals();
		expect(mocks.getSession).not.toHaveBeenCalled();

		await signUpRoute.beforeLoad?.();
		expect(mocks.getSession).toHaveBeenCalledTimes(1);
	});

	it("asks for the setup again after a new account", () => {
		mocks.signUpEmail.mockReturnValue(pendingPromise());
		const { container } = render(<SignUp />);
		fireEvent.submit(container.querySelector("form") as HTMLFormElement);

		mocks.signUpEmail.mock.calls[0][1].onSuccess();
		expect(mocks.removeQueries).toHaveBeenCalledWith({
			queryKey: ["server-setup"],
		});
	});

	it("states the password rule and enforces it in the field", () => {
		render(<SignUp />);

		const password = screen.getByLabelText("Password");
		expect(password.getAttribute("minlength")).toBe("8");
		expect(screen.getByText("Use at least 8 characters.")).toBeDefined();
		expect(password.getAttribute("aria-describedby")).toBeTruthy();
	});
});
