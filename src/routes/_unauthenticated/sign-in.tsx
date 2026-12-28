import {
	createFileRoute,
	useLoaderData,
	useRouter,
	useSearch,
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
import { authClient } from "@/lib/auth-client";
import { pageTitle } from "@/lib/page-title";
import {
	noteSignOut,
	returnSearchSchema,
	SIGNED_IN_HOME,
} from "@/lib/return-path";

export const Route = createFileRoute("/_unauthenticated/sign-in")({
	validateSearch: returnSearchSchema,
	head: pageTitle("Sign in"),
	component: SignIn,
});

const SIGN_IN_FAILED = "Couldn't sign in. Try again.";

function SignIn() {
	const { data: session, isPending } = authClient.useSession();
	const router = useRouter();
	const { next } = useSearch({ from: "/_unauthenticated/sign-in" });
	const setup = useLoaderData({ from: "/_unauthenticated" });
	const emailId = useId();
	const passwordId = useId();
	const flow = useAuthStatus({ isSessionPending: isPending });

	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");

	useEffect(() => {
		if (session && !isPending) {
			router.navigate({ href: next ?? SIGNED_IN_HOME });
		}
	}, [session, isPending, router, next]);

	const handleSignIn = async (e: React.FormEvent) => {
		e.preventDefault();
		if (flow.busy) return;
		flow.start(AuthStatus.Email);
		try {
			await authClient.signIn.email(
				{
					email,
					password,
				},
				{
					onSuccess: (ctx) => {
						// The session starts after the code.
						if (ctx.data?.twoFactorRedirect) {
							router.navigate({ to: "/two-factor", search: { next } });
							return;
						}
						noteSignOut(false);
						router.navigate({ href: next ?? SIGNED_IN_HOME });
					},
					onError: (ctx) => {
						flow.fail(ctx.error.message || SIGN_IN_FAILED);
					},
				},
			);
		} catch (err: unknown) {
			flow.fail(err instanceof Error ? err.message : SIGN_IN_FAILED);
		}
	};

	return (
		<AuthPage
			title="Sign in"
			error={flow.error}
			footer={
				setup?.signUp !== false && (
					<>
						No account yet? <AuthLink to="/sign-up">Create one</AuthLink>
					</>
				)
			}
		>
			{session ? (
				<AuthFormSkeleton fields={2} hasGoogle={setup?.google} />
			) : (
				<>
					{setup?.google && (
						<GoogleAuthSection
							label="Sign in with Google"
							flow={flow}
							next={next}
						/>
					)}
					<form onSubmit={handleSignIn}>
						<fieldset disabled={flow.busy} className="min-w-0 space-y-4">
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
								autoComplete="current-password"
								value={password}
								onChange={setPassword}
								labelAction={
									<AuthLink to="/forgot-password">Forgot password?</AuthLink>
								}
							/>
							<AuthSubmit
								isPending={flow.status === AuthStatus.Email}
								isReady={flow.isReady}
								label="Sign in"
								pendingLabel="Signing in…"
							/>
						</fieldset>
					</form>
				</>
			)}
		</AuthPage>
	);
}
