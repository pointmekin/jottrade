import { Plus } from "lucide-react";
import { useRef } from "react";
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
	fieldId,
	onOpen,
}: {
	hidden: OtherPrompt[];
	fieldId: (prompt: OtherPrompt) => string;
	onOpen: (prompt: OtherPrompt) => void;
}) {
	const chosen = useRef<OtherPrompt | null>(null);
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
				onCloseAutoFocus={(event) => {
					if (!chosen.current) return;
					event.preventDefault();
					document.getElementById(fieldId(chosen.current))?.focus();
					chosen.current = null;
				}}
			>
				{hidden.map((prompt) => (
					<DropdownMenuItem
						key={prompt}
						className="pointer-coarse:min-h-10"
						onSelect={() => {
							chosen.current = prompt;
							onOpen(prompt);
						}}
					>
						{OTHER_PROMPTS[prompt]}
					</DropdownMenuItem>
				))}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
