import { Link } from "@tanstack/react-router";
import { type RefObject, useState } from "react";
import { AccountChoices } from "@/components/account/account-choices";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAccounts } from "@/hooks/use-accounts";
import { AccountProvider } from "@/hooks/use-shown-account";
import { TRADE_REQUIRED_HEADERS } from "@/lib/trade-import";
import type { AccountRecord } from "@/server/portfolioActions";
import { AdjustmentImportZone } from "./AdjustmentImportZone";
import { ImportZone } from "./ImportZone";

export function ImportDialog({
	onClose,
	returnFocus,
}: {
	onClose: () => void;
	returnFocus: RefObject<HTMLElement | null>;
}) {
	const { group } = useAccounts();
	const [account, setAccount] = useState<AccountRecord>();
	const isAsking = group !== undefined && !account;
	return (
		<Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
			<DialogContent
				className="bg-card sm:max-w-3xl"
				onCloseAutoFocus={(event) => {
					event.preventDefault();
					returnFocus.current?.focus();
				}}
			>
				<DialogHeader>
					<DialogTitle>Import journal data</DialogTitle>
					<DialogDescription>
						{isAsking
							? "A file goes to one account. Which account?"
							: "Choose the file type first. Trade history and account adjustments use different CSV formats."}
					</DialogDescription>
				</DialogHeader>
				{isAsking && <AccountChoices label="Accounts" onChoose={setAccount} />}
				{!isAsking && (
					<AccountProvider account={account}>
						<Tabs defaultValue="trades" className="mt-2">
							<TabsList className="grid h-auto w-full grid-cols-2">
								<TabsTrigger
									className="min-w-0 whitespace-normal text-xs sm:text-sm"
									value="trades"
								>
									Trade history CSV
								</TabsTrigger>
								<TabsTrigger
									className="min-w-0 whitespace-normal text-xs sm:text-sm"
									value="adjustments"
								>
									Adjustment CSV
								</TabsTrigger>
							</TabsList>
							{/* A fixed body height keeps the dialog still when the tab changes. */}
							<div className="mt-4 h-[26rem] overflow-y-auto">
								<TabsContent value="trades" className="space-y-3">
									<p className="text-xs leading-5 text-muted-foreground">
										In Exness History of orders, choose the account and date
										range, download the trade CSV, then upload it here. Required
										columns: {TRADE_REQUIRED_HEADERS.join(", ")}. Only buy and
										sell trades import.
									</p>
									<ImportZone onSuccess={onClose} />
								</TabsContent>
								<TabsContent value="adjustments">
									<AdjustmentImportZone onSuccess={onClose} />
								</TabsContent>
							</div>
						</Tabs>
					</AccountProvider>
				)}
				<Link
					to="/settings/data"
					className="justify-self-start text-sm text-muted-foreground hover:text-foreground hover:underline"
				>
					Import history and undo
				</Link>
			</DialogContent>
		</Dialog>
	);
}
