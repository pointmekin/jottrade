import { Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { TagDot } from "@/components/tags/tag-chip";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
	isPendingTag,
	useCreateTag,
	useDeleteTag,
	useTags,
	useUpdateTag,
} from "@/hooks/use-tags";
import {
	normalizeTagName,
	TAG_NAME_MAX_LENGTH,
	TagColor,
	type TradeTag,
} from "@/lib/trade-tag";
import { cn } from "@/lib/utils";
import { SettingsSection } from "./settings-section";

function TagRow({ tag }: { tag: TradeTag }) {
	const [name, setName] = useState(tag.name);
	const update = useUpdateTag(tag);
	const remove = useDeleteTag(tag);
	const isPending = isPendingTag(tag);
	const rename = () => {
		const next = normalizeTagName(name);
		if (!next || next === tag.name) {
			setName(tag.name);
			return;
		}
		update.mutate({ name: next }, { onError: () => setName(tag.name) });
	};

	return (
		<li
			aria-busy={isPending}
			className={cn(
				"flex items-center gap-2 py-1.5",
				isPending && "animate-pulse motion-reduce:animate-none",
			)}
		>
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button
						variant="ghost"
						size="icon"
						disabled={isPending}
						aria-label={`Change color of ${tag.name}`}
					>
						<span className="flex size-3 items-center justify-center">
							<TagDot color={tag.color} />
						</span>
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="start">
					{Object.values(TagColor).map((color) => (
						<DropdownMenuItem
							key={color}
							onSelect={() => update.mutate({ color })}
							className="capitalize"
						>
							<TagDot color={color} /> {color}
						</DropdownMenuItem>
					))}
				</DropdownMenuContent>
			</DropdownMenu>
			<Input
				value={name}
				maxLength={TAG_NAME_MAX_LENGTH}
				disabled={isPending}
				aria-label={`Rename ${tag.name}`}
				onChange={(event) => setName(event.target.value)}
				onBlur={rename}
				onKeyDown={(event) => {
					if (event.key === "Enter") event.currentTarget.blur();
					if (event.key === "Escape") setName(tag.name);
				}}
			/>
			<AlertDialog>
				<AlertDialogTrigger asChild>
					<Button
						variant="ghost"
						size="icon"
						disabled={isPending}
						aria-label={`Delete ${tag.name}`}
					>
						<Trash2 className="size-3.5" />
					</Button>
				</AlertDialogTrigger>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>Delete the tag “{tag.name}”?</AlertDialogTitle>
						<AlertDialogDescription>
							The tag is removed from every trade. The trades stay.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>Cancel</AlertDialogCancel>
						<AlertDialogAction onClick={() => remove.mutate(undefined)}>
							Delete tag
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</li>
	);
}

export function TagSettings() {
	const { data: tags = [], isLoading, isError, refetch } = useTags();
	const create = useCreateTag();
	const [name, setName] = useState("");
	const submit = (event: FormEvent) => {
		event.preventDefault();
		if (!normalizeTagName(name)) return;
		setName("");
		create.mutate(name, {
			onError: () => setName((current) => current || name),
		});
	};

	return (
		<SettingsSection title="Tags and mistakes">
			<p className="max-w-prose text-sm text-muted-foreground">
				Rename a tag to update it on every trade. Names ignore letter case, so
				“FOMO” and “fomo” are one tag. Mistakes are a fixed list, and you choose
				one on the page of a trade.
			</p>
			<form onSubmit={submit} className="flex gap-2">
				<Input
					value={name}
					maxLength={TAG_NAME_MAX_LENGTH}
					placeholder="New tag, for example Late entry"
					aria-label="New tag name"
					onChange={(event) => setName(event.target.value)}
				/>
				<Button type="submit" variant="outline">
					Add tag
				</Button>
			</form>
			{isError && (
				<div role="alert" className="flex items-center gap-3 text-sm">
					<span className="text-warning">Your tags did not load.</span>
					<Button variant="outline" size="sm" onClick={() => refetch()}>
						Try again
					</Button>
				</div>
			)}
			{isLoading && (
				<div className="space-y-2">
					<output className="sr-only">Loading tags</output>
					<Skeleton className="h-9 w-full" />
					<Skeleton className="h-9 w-full" />
					<Skeleton className="h-9 w-full" />
				</div>
			)}
			{!isLoading && !isError && tags.length === 0 && (
				<p className="text-sm text-muted-foreground">
					No tags yet. Add one here or from a trade.
				</p>
			)}
			{tags.length > 0 && (
				<ul className="divide-y divide-border">
					{tags.map((tag) => (
						<TagRow key={`${tag.id}-${tag.name}`} tag={tag} />
					))}
				</ul>
			)}
		</SettingsSection>
	);
}
