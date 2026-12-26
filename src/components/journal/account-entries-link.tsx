import { Link } from "@tanstack/react-router";
import { Landmark } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AccountEntriesView } from "@/lib/account-entry";

export const AccountEntriesLink = () => (
	<Button asChild variant="outline" className="max-md:size-10 max-md:p-0">
		<Link
			to="/settings/accounts"
			search={{ entries: AccountEntriesView.Funding }}
			aria-label="Deposits and adjustments"
		>
			<Landmark strokeWidth={1.5} />
			<span className="max-md:hidden">
				Deposits<span className="max-xl:hidden"> and adjustments</span>
			</span>
		</Link>
	</Button>
);
