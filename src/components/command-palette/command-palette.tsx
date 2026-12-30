import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { CommandPreview } from "@/components/command-palette/command-preview";
import { FindPanel } from "@/components/command-palette/find-panel";
import { useTheme } from "@/components/theme-provider";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "@/components/ui/dialog";
import { useCommandShortcut } from "@/hooks/use-command-shortcut";
import { SymbolMatch } from "@/lib/analysis-scope";
import { authClient } from "@/lib/auth-client";
import {
	type CommandCandidate,
	IntentType,
	isWriteIntent,
} from "@/lib/commands/types";
import { useHiddenAmountsStore } from "@/lib/hidden-amounts-store";
import { CLEARED_TRADE_FILTERS } from "@/lib/journal-search";
import { PeriodPreset } from "@/lib/period";
import { cn } from "@/lib/utils";

const STILL =
	"data-[state=open]:animate-none! data-[state=closed]:animate-none!";

export function CommandPalette({
	open,
	onOpenChange,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const { data: session } = authClient.useSession();
	const navigate = useNavigate();
	const { setTheme } = useTheme();
	const setIsHidden = useHiddenAmountsStore((state) => state.setIsHidden);
	const [query, setQuery] = useState("");
	const [selected, setSelected] = useState<CommandCandidate>();
	const [saving, setSaving] = useState(false);
	const [wasOpen, setWasOpen] = useState(open);
	if (open !== wasOpen) {
		setWasOpen(open);
		if (open) {
			setQuery("");
			setSelected(undefined);
		}
	}
	useCommandShortcut({
		enabled: Boolean(session),
		onToggle: () => {
			if (!saving) onOpenChange(!open);
		},
	});
	if (!session) return null;
	const choose = (candidate: CommandCandidate) => {
		const intent = candidate.intent;
		if (isWriteIntent(intent)) {
			setSelected(candidate);
			return;
		}
		if (intent.type === IntentType.Navigation)
			void navigate({ to: intent.path });
		else if (intent.type === IntentType.Amounts) setIsHidden(intent.isHidden);
		else setTheme(intent.theme);
		onOpenChange(false);
	};
	const openTrade = (tradeId: number) => {
		void navigate({
			to: "/trades/$tradeId",
			params: { tradeId: String(tradeId) },
		});
		onOpenChange(false);
	};
	/** The row counts every trade of the symbol, so the address drops each filter and names all time. */
	const showSymbol = (symbol: string) => {
		void navigate({
			to: "/trades",
			search: {
				...CLEARED_TRADE_FILTERS,
				dateFrom: undefined,
				dateTo: undefined,
				savedView: undefined,
				period: PeriodPreset.All,
				symbol,
				symbolMatch: SymbolMatch.Exact,
			},
		});
		onOpenChange(false);
	};
	const intent = selected?.intent;
	const isPreview = intent !== undefined && isWriteIntent(intent);
	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				if (!saving) onOpenChange(next);
			}}
		>
			<DialogContent
				className={cn(
					STILL,
					"top-4 max-h-[calc(100dvh-2rem)] translate-y-0 grid-cols-[minmax(0,1fr)] gap-0 overflow-y-auto rounded-xl p-0 sm:top-[104px] sm:max-h-[calc(100dvh-120px)] sm:max-w-[600px]",
					!isPreview && "sm:[&>[data-slot=dialog-close]]:hidden",
				)}
				overlayClassName={STILL}
				showCloseButton={!saving}
			>
				<DialogTitle className="sr-only">Find or ask</DialogTitle>
				<DialogDescription className="sr-only">
					Find a trade, go to a page, change the theme, hide the amounts, or
					check a trade or an account entry before you save it.
				</DialogDescription>
				{isPreview ? (
					<CommandPreview
						intent={intent}
						warning={selected?.warning}
						onBack={() => setSelected(undefined)}
						onSuccess={() => onOpenChange(false)}
						onSavingChange={setSaving}
					/>
				) : (
					<FindPanel
						query={query}
						onQueryChange={setQuery}
						onChoose={choose}
						onOpenTrade={openTrade}
						onShowSymbol={showSymbol}
					/>
				)}
			</DialogContent>
		</Dialog>
	);
}
