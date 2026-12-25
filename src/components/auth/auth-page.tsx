import { type ReactNode, useEffect, useRef } from "react";
import { BrandLink } from "@/components/brand-link";

/** The frame of the pages before the app: the name in the corner, one heading and one thing to do. */
export function AuthPage({
	title,
	description,
	error,
	footer,
	children,
}: {
	title: string;
	/** Only when the page needs an instruction. */
	description?: ReactNode;
	error?: string;
	footer: ReactNode;
	children?: ReactNode;
}) {
	const headingRef = useRef<HTMLHeadingElement>(null);
	const shownTitle = useRef(title);
	// A step that replaces the form also removes the button with the focus.
	useEffect(() => {
		if (shownTitle.current === title) return;
		shownTitle.current = title;
		headingRef.current?.focus();
	}, [title]);
	return (
		<div className="flex min-h-dvh flex-col">
			<header className="px-4 pt-2 md:px-7">
				<BrandLink />
			</header>
			<main className="mx-auto w-full max-w-[22rem] flex-1 px-4 pt-[12vh] pb-10">
				<h1
					ref={headingRef}
					tabIndex={-1}
					className="text-2xl font-medium outline-none"
				>
					{title}
				</h1>
				{description && (
					<p className="mt-1.5 text-base text-muted-foreground">
						{description}
					</p>
				)}
				{error && (
					<p role="alert" className="mt-4 text-sm text-warning">
						{error}
					</p>
				)}
				{children && <div className="mt-6">{children}</div>}
				<div className="mt-6 text-sm text-muted-foreground">{footer}</div>
			</main>
		</div>
	);
}
