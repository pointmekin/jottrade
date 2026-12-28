import type { ReactNode } from "react";
import { BrandMark } from "@/components/brand-mark";
import { formatMoney } from "@/lib/currency";
import { METRIC_TONE_CLASS, toneOf } from "@/lib/metric";
import { pageItems } from "@/lib/nav-items";
import { cn } from "@/lib/utils";
import { signed } from "./values";

/** The result of one trade, in its colour. */
export const Result = ({
	value,
	className,
}: {
	value: number;
	className?: string;
}) => (
	<span className={cn(METRIC_TONE_CLASS[toneOf(value)], className)}>
		{signed(value)}
	</span>
);

/** A picture of the app, made of its own parts. A screen reader hears one sentence in place of it. */
export function Picture({
	label,
	className,
	children,
}: {
	label: string;
	className?: string;
	children: ReactNode;
}) {
	return (
		<div role="img" aria-label={label} className={className}>
			<div aria-hidden inert className="contents">
				{children}
			</div>
		</div>
	);
}

/** A phone around a screen of 300 by 620. */
export function Phone({
	className,
	children,
}: {
	className?: string;
	children: ReactNode;
}) {
	return (
		<div
			className={cn(
				"w-[316px] shrink-0 rounded-[46px] bg-pressed p-2 shadow-2xl shadow-black/25 ring-1 ring-edge",
				className,
			)}
		>
			<div className="relative flex h-[620px] flex-col overflow-hidden rounded-[38px] bg-background">
				<div
					aria-hidden
					className="flex h-11 shrink-0 items-center justify-between px-6 text-sm font-medium"
				>
					<span>9:41</span>
					<span className="h-[22px] w-20 rounded-full bg-black" />
					<span className="flex h-2.5 w-5 rounded-[3px] p-px ring-1 ring-muted-foreground">
						<span className="w-3/4 rounded-[1.5px] bg-foreground" />
					</span>
				</div>
				{children}
			</div>
		</div>
	);
}

/** The tab bar of the app on a phone. */
export function PhoneTabs({ active }: { active: string }) {
	return (
		<div className="absolute inset-x-0 bottom-0 grid h-16 grid-cols-5 bg-side pb-2">
			{pageItems.map((item) => (
				<span
					key={item.url}
					className={cn(
						"flex flex-col items-center justify-center gap-1 text-[10px]",
						item.title === active ? "text-foreground" : "text-muted-foreground",
					)}
				>
					<item.icon className="size-4" />
					{item.title}
				</span>
			))}
		</div>
	);
}

/** The sidebar of the app. */
export function MockSidebar({
	active,
	balance,
}: {
	active: string;
	balance: number;
}) {
	return (
		<div className="w-[184px] shrink-0 bg-side p-2">
			<p className="flex h-9 items-center gap-[7px] px-2 text-base font-semibold">
				<BrandMark />
				JotTrade
			</p>
			<p className="px-2 pt-2 pb-4 text-sm">
				Main account
				<span className="block text-muted-foreground">
					{formatMoney(balance)}
				</span>
			</p>
			{pageItems.map((item) => (
				<span
					key={item.url}
					className={cn(
						"flex h-[30px] items-center gap-2 rounded-md px-2 text-sm text-muted-foreground",
						item.title === active && "bg-accent text-foreground",
					)}
				>
					<item.icon className="size-4" />
					{item.title}
				</span>
			))}
		</div>
	);
}
