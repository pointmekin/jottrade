import { Link, type LinkProps } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import type { ReactNode } from "react";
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
	return (
		<div className="space-y-1.5">
			<div className="flex items-center justify-between gap-3">
				<Label htmlFor={id} className="text-sm text-muted-foreground">
					{label}
				</Label>
				{labelAction}
			</div>
			<Input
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
	label,
	pendingLabel,
}: {
	isPending: boolean;
	label: string;
	pendingLabel: string;
}) {
	return (
		<Button
			type="submit"
			size="lg"
			disabled={isPending}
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
	search,
	children,
}: {
	to: LinkProps["to"];
	search?: { next?: string };
	children: ReactNode;
}) {
	return (
		<Link
			to={to}
			search={search as LinkProps["search"]}
			className="text-foreground underline"
		>
			{children}
		</Link>
	);
}

/** The place of the form while the page looks for a session. */
export function AuthFormSkeleton({ fields }: { fields: number }) {
	return (
		<>
			<div aria-hidden="true" className="space-y-4">
				<Skeleton className="h-10" />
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
