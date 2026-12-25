import type { ReactNode } from "react";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { AccountGroup } from "@/lib/account-group";

/** A review belongs to one account, so a finding of all accounts asks which review gets it. */
export function ReviewAccountMenu({
	group,
	trigger,
	onChoose,
}: {
	group: AccountGroup;
	trigger: ReactNode;
	onChoose: (accountId: number) => void;
}) {
	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
			<DropdownMenuContent align="start" className="max-w-72">
				<DropdownMenuLabel>Add to the review of</DropdownMenuLabel>
				{group.accounts.map(({ id, name }) => (
					<DropdownMenuItem key={id} onSelect={() => onChoose(id)}>
						<span className="min-w-0 break-words">{name}</span>
					</DropdownMenuItem>
				))}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
