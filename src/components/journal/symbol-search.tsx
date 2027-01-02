import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export function SymbolSearch({
	value,
	onChange,
	className,
}: {
	value: string;
	onChange: (value: string) => void;
	className?: string;
}) {
	return (
		<div className={cn("relative flex min-w-0 items-center", className)}>
			<Search
				aria-hidden
				className="pointer-events-none absolute left-2.5 size-4 text-muted-foreground"
				strokeWidth={1.5}
			/>
			<Input
				aria-label="Symbol"
				placeholder="Symbol"
				value={value}
				onChange={(event) => onChange(event.target.value)}
				className="pl-8"
			/>
		</div>
	);
}
