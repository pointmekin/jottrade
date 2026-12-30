import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { PreviewResult } from "@/lib/combined-risk";
import { logButtonText } from "@/lib/rule-check-text";
import { TRADE_STATUS_LABEL, TradeStatus } from "@/lib/trade";

type LogStatus = typeof TradeStatus.Open | typeof TradeStatus.Closed;
const STATUS_OPTIONS: Record<LogStatus, string> = {
	[TradeStatus.Open]: TRADE_STATUS_LABEL[TradeStatus.Open],
	[TradeStatus.Closed]: TRADE_STATUS_LABEL[TradeStatus.Closed],
};

/** The parts of the surrounding panel that sit in the first row of the form. */
export type LogTradePanelParts = { title?: ReactNode; close?: ReactNode };

export function LogTradeHeader({
	title,
	close,
	children,
}: LogTradePanelParts & { children?: ReactNode }) {
	return (
		<div className="flex shrink-0 items-center gap-2 px-5 pt-3.5 pb-2.5">
			{title}
			<div className="ml-auto">{children}</div>
			{close}
		</div>
	);
}

export function StatusControl({
	isClosed,
	onChange,
}: {
	isClosed: boolean;
	onChange: (isClosed: boolean) => void;
}) {
	return (
		<SegmentedControl<LogStatus>
			label="Status"
			options={STATUS_OPTIONS}
			value={isClosed ? TradeStatus.Closed : TradeStatus.Open}
			onChange={(status) => onChange(status === TradeStatus.Closed)}
			className="h-7 pointer-coarse:h-9"
		/>
	);
}

export function LogTradeFooter({
	broken,
	isSaving,
	isDisabled,
	canKeepDraft,
	error,
	storageAlert,
	onCancel,
}: {
	broken: PreviewResult[];
	isSaving: boolean;
	isDisabled: boolean;
	canKeepDraft: boolean;
	error: Error | null;
	storageAlert: ReactNode;
	onCancel?: () => void;
}) {
	return (
		<div className="shrink-0 space-y-2 border-t border-border px-5 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
			{error && (
				<p role="alert" className="text-sm text-warning">
					Not saved. {canKeepDraft && "Your draft stays on this device. "}
					{error.message}
				</p>
			)}
			{storageAlert}
			<div className="flex gap-2">
				<Button
					type="submit"
					variant={broken.length ? "warning" : "default"}
					disabled={isDisabled}
					className="h-[34px] min-w-0 flex-1 pointer-coarse:h-11"
				>
					{isSaving ? "Logging…" : logButtonText(broken)}
				</Button>
				{onCancel && (
					<Button
						type="button"
						variant="ghost"
						onClick={onCancel}
						className="h-[34px] pointer-coarse:h-11"
					>
						{canKeepDraft ? "Keep as draft" : "Cancel"}
					</Button>
				)}
			</div>
		</div>
	);
}
