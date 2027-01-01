import { useAccounts } from "@/hooks/use-accounts";
import { useMoney } from "@/hooks/use-money";
import { accountNote } from "@/lib/account";
import { formatBalance } from "@/lib/account-menu";
import type { AccountRecord } from "@/server/portfolioActions";

/** The accounts of the trader as buttons, for a part that needs one of them. The sample account is not one, and an archived one is not either. */
export function AccountChoices({
	label,
	onChoose,
	noteOf,
}: {
	label: string;
	onChoose: (account: AccountRecord) => void;
	noteOf?: (account: AccountRecord) => string | undefined;
}) {
	const { accounts, accountsInUse } = useAccounts();
	const own = accountsInUse.filter(({ isSample }) => !isSample);
	const money = useMoney();
	const notesOf = (account: AccountRecord) =>
		[accountNote(account), noteOf?.(account)].filter(Boolean);
	return (
		<ul aria-label={label} className="-mx-2 max-w-md">
			{own.map((account) => (
				<li key={account.id}>
					<button
						type="button"
						onClick={() => onChoose(account)}
						className="flex min-h-10 w-full items-center gap-3 rounded-md px-2 py-1.5 text-left text-sm hover:bg-hover pointer-coarse:min-h-11"
					>
						<span className="min-w-0 flex-1">
							<span className="line-clamp-2 break-words">{account.name}</span>
							{notesOf(account).length > 0 && (
								<span className="block text-xs text-muted-foreground">
									{notesOf(account).join(", ")}
								</span>
							)}
						</span>
						<span className="shrink-0 text-muted-foreground tabular-nums">
							{formatBalance(account, accounts, money)}
						</span>
					</button>
				</li>
			))}
		</ul>
	);
}
