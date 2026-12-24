import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import {
	AuthAside,
	type AuthAsideProps,
} from "@/components/auth/auth-page-parts";
import { buttonVariants } from "@/components/ui/button";

const PASSWORD_ASIDE: AuthAsideProps = {
	heading: "Get back to your trading record.",
	description: "Set a new password, then continue where you stopped.",
	steps: ["Request", "Reset", "Sign in"],
};

interface PasswordPageLayoutProps {
	title: string;
	description: string;
	children: ReactNode;
	aside?: AuthAsideProps;
}

export function PasswordPageLayout({
	title,
	description,
	children,
	aside = PASSWORD_ASIDE,
}: PasswordPageLayoutProps) {
	return (
		<div className="grid min-h-screen overflow-hidden lg:grid-cols-[minmax(0,1fr)_30rem]">
			<AuthAside {...aside} />
			<main className="flex items-center justify-center px-6 py-10">
				<div className="w-full max-w-[380px] border-y border-border py-7">
					<div className="mb-6">
						<h1 className="mb-1 text-xl font-medium text-foreground">
							{title}
						</h1>
						<p className="text-sm text-muted-foreground">{description}</p>
					</div>
					{children}
					<Link
						to="/sign-in"
						className="mt-6 inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
					>
						<ArrowLeft className="h-4 w-4" />
						Back to sign in
					</Link>
				</div>
			</main>
		</div>
	);
}

export function FormError({ message }: { message: string }) {
	return (
		<div
			role="alert"
			className="mb-5 rounded-md bg-destructive-wash p-3.5 text-sm text-destructive"
		>
			{message}
		</div>
	);
}

export function FormNotice({ children }: { children: ReactNode }) {
	return (
		<output className="block rounded-md border border-border bg-hover p-3.5 text-sm text-foreground">
			{children}
		</output>
	);
}

export const SUBMIT_CLASS = buttonVariants({
	size: "lg",
	className: "mt-2 w-full",
});
