import { Link } from "@tanstack/react-router";
import { BrandMark } from "@/components/brand-mark";

/** The name in the corner of the public pages. */
export function BrandLink() {
	return (
		<Link
			to="/"
			className="inline-flex items-center gap-[7px] rounded-md py-2 text-base font-semibold"
		>
			<BrandMark />
			JotTrade
		</Link>
	);
}
