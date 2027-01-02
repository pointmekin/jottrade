import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { copyText } from "@/lib/copy-text";
import { cn } from "@/lib/utils";

const SHOWN_MS = 2_000;

/** The two states share one place, so the button keeps its size. */
const SWAP =
	"col-start-1 row-start-1 inline-flex items-center gap-1.5 transition-[opacity,scale] duration-150 ease-smooth";
const AWAY = "scale-90 opacity-0";

function CopyButton({ text, label }: { text: string; label: string }) {
	const [isCopied, setIsCopied] = useState(false);
	useEffect(() => {
		if (!isCopied) return;
		const timer = setTimeout(() => setIsCopied(false), SHOWN_MS);
		return () => clearTimeout(timer);
	}, [isCopied]);
	const handleCopy = () =>
		copyText(text).then(
			() => setIsCopied(true),
			() => toast.error("Couldn't copy. Select the text and copy it."),
		);
	return (
		<Button
			variant="ghost"
			aria-label={label}
			onClick={handleCopy}
			className="shrink-0 text-current hover:bg-foreground/8 hover:text-current"
		>
			<span aria-hidden className="grid">
				<span className={cn(SWAP, isCopied && AWAY)}>
					<Copy strokeWidth={1.5} />
					<span className="max-sm:hidden">Copy</span>
				</span>
				<span className={cn(SWAP, !isCopied && AWAY)}>
					<Check strokeWidth={1.5} />
					<span className="max-sm:hidden">Copied</span>
				</span>
			</span>
			<output className="sr-only">{isCopied && "Copied"}</output>
		</Button>
	);
}

/** A command or an address. Long ones wrap, so a phone shows all of it. */
export const CodeBlock = ({ text, name }: { text: string; name: string }) => (
	<div className="flex items-start justify-between gap-2 rounded-lg bg-field p-1.5 pl-4">
		<pre className="min-w-0 py-1.5 font-sans text-base whitespace-pre-wrap [overflow-wrap:anywhere] pointer-coarse:py-2.5">
			<code className="font-sans">{text}</code>
		</pre>
		<CopyButton text={text} label={`Copy: ${name}`} />
	</div>
);

/** What the trader asks. It has the look of a note, because these are the trader's words. */
export const Prompt = ({
	text,
	isLarge,
	className,
}: {
	text: string;
	isLarge?: boolean;
	className?: string;
}) => (
	<div
		className={cn(
			"flex items-start justify-between gap-2 rounded-xl rounded-tl-none bg-pen-wash text-pen",
			isLarge
				? "p-3 pl-5 text-lg/6 sm:text-[1.3125rem] sm:leading-8"
				: "p-1.5 pl-4 text-lg/6",
			className,
		)}
	>
		<p className="min-w-0 py-1 text-pretty pointer-coarse:py-2">{text}</p>
		<CopyButton text={text} label={`Copy: ${text}`} />
	</div>
);
