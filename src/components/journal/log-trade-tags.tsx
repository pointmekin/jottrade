import { Plus } from "lucide-react";
import { useWatch } from "react-hook-form";
import { TagChip } from "@/components/tags/tag-chip";
import { TagPicker } from "@/components/tags/tag-picker";
import { Button } from "@/components/ui/button";
import { useTags } from "@/hooks/use-tags";
import type { CaptureForm } from "./trade-entry-fields";

/** A tag that was deleted in between has no name to show, and the save leaves it out. */
export function LogTradeTags({ form }: { form: CaptureForm }) {
	const { data: tags = [] } = useTags();
	const ids = useWatch({ control: form.control, name: "tagIds" }) ?? [];
	const chosen = new Set(ids);
	const toggle = (id: number) => {
		// A new tag comes back from the server later, so its choice must read the tags of that moment.
		const now = form.getValues("tagIds") ?? [];
		form.setValue(
			"tagIds",
			now.includes(id) ? now.filter((other) => other !== id) : [...now, id],
		);
	};
	return (
		<fieldset className="min-w-0">
			<legend className="mb-2 text-xs text-muted-foreground">Tags</legend>
			<div className="flex flex-wrap items-center gap-1.5">
				{tags
					.filter(({ id }) => chosen.has(id))
					.map((tag) => (
						<TagChip key={tag.id} tag={tag} onRemove={() => toggle(tag.id)} />
					))}
				<TagPicker
					selectedIds={ids}
					onSelect={({ id }) => toggle(id)}
					trigger={
						<Button type="button" variant="outline" size="sm">
							<Plus className="size-3.5" /> Add tag
						</Button>
					}
				/>
			</div>
		</fieldset>
	);
}
