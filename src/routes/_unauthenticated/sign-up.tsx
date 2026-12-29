import { useQueryClient } from "@tanstack/react-query";
import {
	createFileRoute,
	redirect,
	useLoaderData,
	useRouter,
} from "@tanstack/react-router";
import { useEffect, useId, useState } from "react";
import {
	AuthField,
	AuthFormSkeleton,
	AuthLink,
	AuthSubmit,
} from "@/components/auth/auth-form";
import { AuthPage } from "@/components/auth/auth-page";
import { GoogleAuthSection } from "@/components/auth/google-auth-section";
import { AuthStatus, useAuthStatus } from "@/components/auth/use-auth-status";
import { serverSetupQuery } from "@/hooks/use-server-setup";
import { authClient } from "@/lib/auth-client";
import { pageTitle } from "@/lib/page-title";
import { PASSWORD_MIN_LENGTH } from "@/lib/password";
import { noteSignOut } from "@/lib/return-path";

export const Route = createFileRoute("/_unauthenticated/sign-up")({
	beforeLoad: async () => {
		// The server would call its own API with no cookies, so the answer is always
		// "no session". SignUp redirects a signed-in visitor after the first load.
		if (typeof window === "undefined") return;
		try {
			// With a direct import, the first script of each page would hold the auth client.
			const { authClient } = await import("@/lib/auth-client");
			const { data } = await authClient.getSession();
			if (data) {
				throw redirect({
					to: "/home",
				});
			}
		} catch (e) {
			if (e instanceof Response) throw e;
		}
	},
	head: pageTitle("Create account"),
	component: SignUp,
});

const SIGN_UP_FAILED = "Couldn't create the account. Try again.";

function SignUp() {
	const { data: session, isPending } = authClient.useSession();
	const router = useRouter();
	const queryClient = useQueryClient();
	const setup = useLoaderData({ from: "/_unauthenticated" });
	const nameId = useId();
	const emailId = useId();
	const passwordId = useId();
	const flow = useAuthStatus({ isSessionPending: isPending });

	const [name, setName] = useState("");
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");

	useEffect(() => {
		if (session && !isPending) {
			router.navigate({ to: "/home" });
		}
	}, [session, isPending, router]);

	const handleSignUp = async (e: React.FormEvent) => {
		e.preventDefault();
		if (flow.busy) return;
		flow.start(AuthStatus.Email);
		try {
			await authClient.signUp.email(
				{
					email,
					password,
					name,
				},
				{
					onSuccess: () => {
						// The first account can close the sign-up.
						queryClient.removeQueries({ queryKey: serverSetupQuery.queryKey });
						noteSignOut(false);
						router.navigate({ to: "/home" });
					},
					onError: (ctx) => {
						flow.fail(ctx.error.message || SIGN_UP_FAILED);
					},
				},
			);
		} catch (err: unknown) {
			flow.fail(err instanceof Error ? err.message : SIGN_UP_FAILED);
		}
	};

	const footer = (
		<>
			Have an account? <AuthLink to="/sign-in">Sign in</AuthLink>
		</>
	);
	if (setup?.signUp === false)
		return (
			<AuthPage
				title="Create account"
				description="Sign-up is closed on this server."
				footer={footer}
			/>
		);
	return (
		<AuthPage title="Create account" error={flow.error} footer={footer}>
			{session ? (
				<AuthFormSkeleton fields={3} hasGoogle={setup?.google} />
			) : (
				<>
					{setup?.google && (
						<GoogleAuthSection label="Sign up with Google" flow={flow} />
					)}
					<form onSubmit={handleSignUp}>
						<fieldset disabled={flow.busy} className="min-w-0 space-y-4">
							<AuthField
								id={nameId}
								label="Name"
								type="text"
								autoComplete="name"
								value={name}
								onChange={setName}
							/>
							<AuthField
								id={emailId}
								label="Email"
								type="email"
								autoComplete="email"
								value={email}
								onChange={setEmail}
							/>
							<AuthField
								id={passwordId}
								label="Password"
								type="password"
								autoComplete="new-password"
								value={password}
								onChange={setPassword}
								minLength={PASSWORD_MIN_LENGTH}
								hint={`Use at least ${PASSWORD_MIN_LENGTH} characters.`}
							/>
							<AuthSubmit
								isPending={flow.status === AuthStatus.Email}
								isReady={flow.isReady}
								label="Create account"
								pendingLabel="Creating account…"
							/>
						</fieldset>
					</form>
				</>
			)}
		</AuthPage>
	);
}
