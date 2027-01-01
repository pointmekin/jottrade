import { Link } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import { type RefObject, useState } from "react";
import { AccountChoices } from "@/components/account/account-choices";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { useAccounts } from "@/hooks/use-accounts";
import { AccountProvider } from "@/hooks/use-shown-account";
import type { AccountRecord } from "@/server/portfolioActions";
import { ImportOtherWays } from "./import-other-ways";
import { StatementImport } from "./statement-import";

export function ImportDialog({
	onClose,
	returnFocus,
}: {
	onClose: () => void;
	returnFocus: RefObject<HTMLElement | null>;
}) {
	const { group, activeAccount, targetAccount } = useAccounts();
	const [account, setAccount] = useState<AccountRecord>();
	const [isChoosing, setIsChoosing] = useState(
		group !== undefined || activeAccount !== targetAccount,
	);
	const [hasOtherWays, setHasOtherWays] = useState(false);
	const target = account ?? targetAccount;
	return (
		<Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
			<DialogContent
				className="max-h-[calc(100dvh-2rem)] grid-cols-[minmax(0,1fr)] overflow-y-auto bg-card max-sm:p-4 sm:max-w-3xl"
				onCloseAutoFocus={(event) => {
					event.preventDefault();
					returnFocus.current?.focus();
				}}
			>
				<DialogHeader className="text-left">
					<DialogTitle>
						{hasOtherWays ? "Other ways to import" : "Import from Exness"}
					</DialogTitle>
					<DialogDescription>
						{isChoosing && "The records go to one account. Which account?"}
						{!isChoosing &&
							!hasOtherWays &&
							"One account statement brings your trades, deposits, withdrawals and dividends."}
						{!isChoosing &&
							hasOtherWays &&
							"Use a report of MetaTrader 5, a Flex Query of Interactive Brokers, or a CSV file from any platform."}
					</DialogDescription>
				</DialogHeader>
				{isChoosing && (
					<AccountChoices
						label="Accounts"
						onChoose={(chosen) => {
							setAccount(chosen);
							setIsChoosing(false);
						}}
					/>
				)}
				{!isChoosing && (
					<AccountProvider account={account}>
						<ImportTarget
							name={target?.name}
							onChange={() => setIsChoosing(true)}
						/>
						{!hasOtherWays && (
							<p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
								Not with Exness?
								<Button
									variant="outline"
									size="sm"
									onClick={() => setHasOtherWays(true)}
								>
									Import from another broker or platform
								</Button>
							</p>
						)}
						{hasOtherWays ? (
							<ImportOtherWays key={target?.id} onDone={onClose} />
						) : (
							<StatementImport key={target?.id} onDone={onClose} />
						)}
						<div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted-foreground *:hover:text-foreground *:hover:underline">
							<button
								type="button"
								className="flex items-center gap-1"
								onClick={() => setHasOtherWays(!hasOtherWays)}
							>
								{hasOtherWays && <ChevronLeft className="size-4" />}
								{hasOtherWays
									? "Back to the statement PDF"
									: "Other ways to import"}
							</button>
							<Link to="/settings/data">Import history and undo</Link>
						</div>
					</AccountProvider>
				)}
			</DialogContent>
		</Dialog>
	);
}

/** Only when there is another account to choose. */
function ImportTarget({
	name,
	onChange,
}: {
	name?: string;
	onChange: () => void;
}) {
	const { accountsInUse } = useAccounts();
	if (accountsInUse.filter(({ isSample }) => !isSample).length < 2) return null;
	return (
		<p className="flex flex-wrap items-center gap-2 text-sm">
			Import into {name}
			<Button variant="outline" size="sm" onClick={onChange}>
				Change account
			</Button>
		</p>
	);
}
