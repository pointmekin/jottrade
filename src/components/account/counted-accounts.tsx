import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useAccounts } from "@/hooks/use-accounts";
import { AccountKind } from "@/lib/account";
import {
	type AccountGroup,
	countedText,
	hasSeveralClocks,
	LeftOutReason,
	leftOutText,
} from "@/lib/account-group";
import { cn } from "@/lib/utils";

const FIRST_NAMES = 3;
const PLAIN_CLASS =
	"h-auto px-0 text-foreground pointer-coarse:h-9 pointer-coarse:px-0";

function DemoSwitch({ group }: { group: AccountGroup }) {
	const { setWithDemo } = useAccounts();
	const hasDemo =
		group.accounts.some(({ kind }) => kind === AccountKind.Demo) ||
		group.leftOut.some(({ reason }) => reason === LeftOutReason.Demo);
	if (!hasDemo) return null;
	return (
		<Button
			variant="link"
			className={PLAIN_CLASS}
			onClick={() => setWithDemo(!group.withDemo)}
		>
			{group.withDemo ? "Leave out demo accounts" : "Include demo accounts"}
		</Button>
	);
}

function CountedText({
	group: { accounts },
	isWhole,
}: {
	group: AccountGroup;
	isWhole: boolean;
}) {
	const [isOpen, setIsOpen] = useState(false);
	const isAll = isWhole || isOpen;
	if (!accounts.length) return <span>No account counts here.</span>;
	return (
		<>
			<span className="min-w-0 break-words">
				Counts {countedText(accounts, isAll ? undefined : FIRST_NAMES)}.
			</span>
			{!isAll && accounts.length > FIRST_NAMES && (
				<Button
					variant="link"
					className={PLAIN_CLASS}
					onClick={() => setIsOpen(true)}
				>
					Show all
				</Button>
			)}
		</>
	);
}

/** Which accounts the numbers of a page add up, and which not. Nothing with one account. */
export function CountedAccounts({
	isWhole = false,
	className,
}: {
	/** Names every account at once. */
	isWhole?: boolean;
	className?: string;
}) {
	const { group } = useAccounts();
	if (!group) return null;
	return (
		<section
			aria-label="Counted accounts"
			className={cn(
				"flex flex-wrap items-baseline gap-x-2 text-sm text-muted-foreground",
				className,
			)}
		>
			<CountedText group={group} isWhole={isWhole} />
			{group.leftOut.length > 0 && (
				<span className="min-w-0 break-words">
					Left out: {leftOutText(group.leftOut)}.
				</span>
			)}
			{hasSeveralClocks(group.accounts) && (
				<span>Days and times are those of each account.</span>
			)}
			<DemoSwitch group={group} />
		</section>
	);
}
