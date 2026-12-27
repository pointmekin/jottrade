import { Link, type LinkProps, useHydrated } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export function AuthField({
	id,
	label,
	labelAction,
	hint,
	onChange,
	...input
}: {
	id: string;
	label: string;
	type: string;
	autoComplete: string;
	value: string;
	onChange: (value: string) => void;
	labelAction?: ReactNode;
	hint?: string;
	minLength?: number;
}) {
	const hintId = `${id}-hint`;
	const inputRef = useRef<HTMLInputElement>(null);
	const { value } = input;
	// React sends no event for text that the visitor typed before hydration, and
	// the next render would delete it.
	useEffect(() => {
		const typed = inputRef.current?.value;
		if (typed && typed !== value) onChange(typed);
	}, [value, onChange]);
	return (
		<div className="space-y-1.5">
			<div className="flex items-center justify-between gap-3">
				<Label htmlFor={id} className="text-sm text-muted-foreground">
					{label}
				</Label>
				{labelAction}
			</div>
			<Input
				ref={inputRef}
				id={id}
				onChange={(event) => onChange(event.target.value)}
				aria-describedby={hint ? hintId : undefined}
				className="h-10"
				required
				{...input}
			/>
			{hint && (
				<p id={hintId} className="text-xs text-muted-foreground">
					{hint}
				</p>
			)}
		</div>
	);
}

export function AuthSubmit({
	isPending,
	isReady = true,
	label,
	pendingLabel,
}: {
	isPending: boolean;
	isReady?: boolean;
	label: string;
	pendingLabel: string;
}) {
	// Before hydration the browser would submit the form itself, reload the page
	// and lose the text. A disabled submit button also stops the Enter key.
	const isHydrated = useHydrated();
	return (
		<Button
			type="submit"
			size="lg"
			disabled={isPending || !isReady || !isHydrated}
			className={cn("w-full", isPending && "disabled:opacity-100")}
			aria-busy={isPending}
		>
			{isPending && <Loader2 className="animate-spin" />}
			{isPending ? pendingLabel : label}
		</Button>
	);
}

/** A link inside the text of a public page. */
export function AuthLink({
	to,
	children,
}: {
	to: LinkProps["to"];
	children: ReactNode;
}) {
	return (
		<Link to={to} className="text-foreground underline">
			{children}
		</Link>
	);
}

/** The place of the form while the page looks for a session. */
export function AuthFormSkeleton({
	fields,
	hasGoogle,
}: {
	fields: number;
	hasGoogle?: boolean;
}) {
	return (
		<>
			<div aria-hidden="true" className="space-y-4">
				{hasGoogle && <Skeleton className="h-10" />}
				{Array.from({ length: fields }, (_, index) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: static placeholder rows
					<div key={index} className="space-y-1.5">
						<Skeleton className="h-4 w-16" />
						<Skeleton className="h-10" />
					</div>
				))}
				<Skeleton className="h-10" />
			</div>
			<output className="sr-only">Checking your session</output>
		</>
	);
}
