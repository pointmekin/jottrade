import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { useCallback, useId, useRef } from "react";
import { AccountsPending } from "@/components/account/account-required";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useAccounts } from "@/hooks/use-accounts";
import { isInUse } from "@/lib/account";
import type { ChallengeForm } from "@/lib/challenge-form";
import { FIRM_NOTE } from "@/lib/challenge-text";
import { FIELD_CLASS } from "@/lib/field-class";
import { cn } from "@/lib/utils";
import { ChallengeFields } from "./challenge-fields";
import { ChallengeResultView } from "./challenge-result";

type Search = { account?: number; limits?: ChallengeForm; start?: string };

const isSame = (a: ChallengeForm | undefined, b: ChallengeForm) =>
	JSON.stringify(a) === JSON.stringify(b);

/** The limits of a prop challenge on the trading days of one account. It only reads. */
export function ChallengePage({
	search: { account: accountId, limits, start },
	onSearchChange,
}: {
	search: Search;
	onSearchChange: (changes: Search, options?: { replace: boolean }) => void;
}) {
	const { accounts, activeAccount } = useAccounts();
	const selectId = useId();
	const resultRef = useRef<HTMLElement>(null);
	/** The trader pressed the button, and the answer is not there yet. */
	const isAsked = useRef(false);
	const asked = accounts.find(({ id }) => id === accountId);
	const account = asked ?? activeAccount;
	// An archived account is not a new choice, but one that is open to read stays.
	const choices = accounts.filter(
		(item) => isInUse(item) || item.id === account?.id,
	);

	const showResult = useCallback(() => {
		resultRef.current?.scrollIntoView({ block: "start" });
		resultRef.current?.focus({ preventScroll: true });
	}, []);
	const showIfAsked = useCallback(() => {
		if (isAsked.current) showResult();
		isAsked.current = false;
	}, [showResult]);

	return (
		<div className="max-w-3xl space-y-6">
			<div className="space-y-2">
				<Button asChild variant="ghost" className="-ml-2.5">
					<Link to="/settings/accounts">
						<ArrowLeft />
						Accounts
					</Link>
				</Button>
				<h2 className="text-2xl font-medium">Test a prop challenge</h2>
				<p className="max-w-prose text-sm text-muted-foreground">
					A start on each past trading day goes forward until your closed trades
					reach the target or a limit. Nothing here changes an account, a rule
					or a trade.{!limits && ` ${FIRM_NOTE}`}
				</p>
			</div>
			{accounts.length === 0 ? (
				<AccountsPending />
			) : (
				<div className="max-w-md space-y-1.5">
					<Label htmlFor={selectId}>Use the trades of</Label>
					<select
						id={selectId}
						value={account?.id ?? ""}
						onChange={(event) =>
							onSearchChange(
								{ account: Number(event.target.value), start: undefined },
								{ replace: true },
							)
						}
						className={cn("w-full", FIELD_CLASS)}
					>
						{!account && (
							<option value="" disabled>
								Choose one account
							</option>
						)}
						{choices.map(({ id, name, currency }) => (
							<option key={id} value={id}>
								{name}, {currency}
							</option>
						))}
					</select>
				</div>
			)}
			{account && (
				<ChallengeFields
					account={account}
					limits={limits}
					onTry={(next) => {
						if (isSame(limits, next)) showResult();
						else {
							isAsked.current = true;
							onSearchChange({
								account: account.id,
								limits: next,
								start: undefined,
							});
						}
					}}
				/>
			)}
			{account && limits && (
				<ChallengeResultView
					key={`${account.id} ${JSON.stringify(limits)}`}
					ref={resultRef}
					account={account}
					limits={limits}
					onReady={showIfAsked}
					openStart={start}
					onOpenStart={(day) =>
						onSearchChange({ start: day }, { replace: true })
					}
				/>
			)}
		</div>
	);
}
