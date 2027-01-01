import { Link } from "@tanstack/react-router";
import { Check, ChevronDown } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { TradeCaptureValues } from "@/lib/trade-capture";
import {
	describeTemplate,
	listText,
	startFromTemplate,
	type TradeTemplate,
} from "@/lib/trade-template";

/** Hidden until the trader has a template, so a new trader sees nothing new. */
export function TemplateMenu({
	values,
	templates,
	templateId,
	onStart,
}: {
	values: TradeCaptureValues;
	templates: TradeTemplate[];
	templateId: number | null | undefined;
	onStart: (
		values: Partial<TradeCaptureValues>,
		templateId: number | null,
	) => void;
}) {
	const [asked, setAsked] = useState<TradeTemplate>();
	if (!templates.length) return null;
	const current = templates.find(({ id }) => id === templateId);
	const startWith = (template: TradeTemplate | null) =>
		startFromTemplate(values, current?.values ?? {}, template?.values ?? {});
	const start = (template: TradeTemplate | null) =>
		onStart(startWith(template).values, template?.id ?? null);
	const choose = (template: TradeTemplate | null) => {
		if (template && startWith(template).replaced.length) setAsked(template);
		else start(template);
	};
	// The form stays open for typing below the question, so read it again each time.
	const replaced = asked ? startWith(asked).replaced : [];
	return (
		<div className="space-y-2">
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button type="button" variant="outline" className="max-w-full">
						<span className="truncate">
							{current ? `Template: ${current.name}` : "Start from a template"}
						</span>
						<ChevronDown aria-hidden />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="start" className="w-80 max-w-[90vw]">
					{templates.map((template) => (
						<DropdownMenuItem
							key={template.id}
							className="flex-col items-start gap-0.5"
							onSelect={() => choose(template)}
						>
							<span className="flex w-full items-center gap-2">
								<span className="truncate">{template.name}</span>
								{template.id === current?.id && (
									<Check aria-label="In this form" className="size-3.5" />
								)}
							</span>
							<span className="text-xs text-muted-foreground">
								{describeTemplate(template.values)}
							</span>
						</DropdownMenuItem>
					))}
					<DropdownMenuSeparator />
					{current && (
						<DropdownMenuItem onSelect={() => choose(null)}>
							Start without a template
						</DropdownMenuItem>
					)}
					<DropdownMenuItem asChild>
						<Link to="/settings/templates">Change your templates</Link>
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
			{asked && (
				<div role="alert" className="space-y-2 text-sm">
					<p>
						{replaced.length
							? `“${asked.name}” replaces the ${listText(replaced)} in this form.`
							: `Start from “${asked.name}”?`}
					</p>
					<div className="flex gap-2">
						<Button type="button" onClick={() => start(asked)}>
							Replace
						</Button>
						<Button
							type="button"
							variant="outline"
							onClick={() => setAsked(undefined)}
						>
							Keep mine
						</Button>
					</div>
				</div>
			)}
		</div>
	);
}
