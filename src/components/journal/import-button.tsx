import { Import } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ImportDialog } from "./import-dialog";

/** Next to Log trade, because both add trades. */
export function ImportButton() {
	const trigger = useRef<HTMLButtonElement>(null);
	const [isOpen, setIsOpen] = useState(false);
	return (
		<>
			<Button
				ref={trigger}
				variant="outline"
				className="max-md:size-10 max-md:p-0"
				onClick={() => setIsOpen(true)}
			>
				<Import strokeWidth={1.5} />
				<span className="max-md:sr-only">Import</span>
			</Button>
			{isOpen && (
				<ImportDialog onClose={() => setIsOpen(false)} returnFocus={trigger} />
			)}
		</>
	);
}
