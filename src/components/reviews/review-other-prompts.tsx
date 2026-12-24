import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { OTHER_PROMPTS, type OtherPrompt } from "@/lib/review-prompts";

/** The prompts that are not on the page yet. */
export function AnotherPrompt({
	hidden,
	onOpen,
}: {
	hidden: OtherPrompt[];
	onOpen: (prompt: OtherPrompt) => void;
}) {
	if (hidden.length === 0) return null;
	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button variant="ghost" className="-ml-2.5 pointer-coarse:-ml-3.5">
					<Plus strokeWidth={1.5} />
					Another prompt
				</Button>
			</DropdownMenuTrigger>
			{/* The new field takes the focus, not the button that opened the menu. */}
			<DropdownMenuContent
				align="start"
				onCloseAutoFocus={(event) => event.preventDefault()}
			>
				{hidden.map((prompt) => (
					<DropdownMenuItem
						key={prompt}
						className="pointer-coarse:min-h-10"
						onSelect={() => onOpen(prompt)}
					>
						{OTHER_PROMPTS[prompt]}
					</DropdownMenuItem>
				))}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
