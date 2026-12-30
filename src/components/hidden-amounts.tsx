import { EyeOff } from "lucide-react";
import { use } from "react";
import { Button } from "@/components/ui/button";
import { HiddenAmountsContext } from "@/hooks/use-money";
import { useHiddenAmountsStore } from "@/lib/hidden-amounts-store";

/** In the page bar only while the amounts are hidden, so that one press shows them again. */
export function ShowAmountsButton() {
	const isHidden = use(HiddenAmountsContext);
	const setIsHidden = useHiddenAmountsStore((state) => state.setIsHidden);
	if (!isHidden) return null;
	return (
		<Button
			variant="ghost"
			size="icon"
			aria-label="Show amounts"
			title="Show amounts"
			className="max-md:size-10 pointer-coarse:size-10"
			onClick={() => setIsHidden(false)}
		>
			<EyeOff />
		</Button>
	);
}
