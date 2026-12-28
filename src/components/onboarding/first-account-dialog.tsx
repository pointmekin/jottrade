import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { CurrencySelect } from "@/components/account/currency-select";
import { FixedCurrency } from "@/components/account/fixed-currency";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import {
	Form,
	FormControl,
	FormField,
	FormItem,
	FormLabel,
	FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { useAccounts } from "@/hooks/use-accounts";
import { useCanChooseCurrency } from "@/hooks/use-currency-use";
import { DEFAULT_CURRENCY, SUPPORTED_CURRENCIES } from "@/lib/currency";
import { type FirstAccountInput, firstAccountSchema } from "@/lib/onboarding";
import { QueryKey } from "@/lib/query-keys";
import { setupFirstAccount } from "@/server/onboardingActions";

const TIMEZONE_LIST_ID = "first-account-timezones";

function browserTimeZone() {
	return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

interface FirstAccountDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}

export function FirstAccountDialog({
	open,
	onOpenChange,
}: FirstAccountDialogProps) {
	const queryClient = useQueryClient();
	const { accounts, activeAccount, group, setActiveAccount } = useAccounts();
	// With "All accounts" the form names the default account, which it sets up.
	const account = activeAccount ?? accounts.find((item) => item.isDefault);
	// The dialog has no DialogTrigger, so Radix cannot return focus on close.
	const openerRef = useRef<HTMLElement | null>(null);
	const form = useForm<FirstAccountInput>({
		resolver: zodResolver(firstAccountSchema),
		values: {
			name: account?.name ?? "",
			broker: account?.description ?? "",
			currency: (SUPPORTED_CURRENCIES as readonly string[]).includes(
				account?.currency ?? "",
			)
				? (account?.currency as FirstAccountInput["currency"])
				: DEFAULT_CURRENCY,
			timezone: browserTimeZone(),
		},
	});

	const canChooseCurrency = useCanChooseCurrency(account?.id, open);
	const saveMutation = useMutation({
		mutationFn: ({ currency, ...values }: FirstAccountInput) =>
			setupFirstAccount({
				data: {
					...values,
					...(canChooseCurrency && { currency }),
					accountId: account?.id,
				},
			}),
		onSuccess: async ({ accountId }) => {
			await queryClient.invalidateQueries({ queryKey: [QueryKey.Accounts] });
			await queryClient.invalidateQueries({ queryKey: [QueryKey.Onboarding] });
			await queryClient.invalidateQueries({
				queryKey: [QueryKey.ReviewPreferences],
			});
			if (!group) setActiveAccount(accountId);
			toast.success("Account ready");
			onOpenChange(false);
		},
	});

	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				if (saveMutation.isPending) return;
				onOpenChange(next);
			}}
		>
			<DialogContent
				className="bg-card sm:max-w-md"
				onOpenAutoFocus={() => {
					openerRef.current = document.activeElement as HTMLElement | null;
				}}
				onCloseAutoFocus={(event) => {
					event.preventDefault();
					openerRef.current?.focus();
				}}
			>
				<DialogHeader>
					<DialogTitle>Set up your trading account</DialogTitle>
					<DialogDescription>
						Your trades, deposits and reviews live in this account. You can
						change these details later in Settings.
					</DialogDescription>
				</DialogHeader>
				<Form {...form}>
					<form
						onSubmit={form.handleSubmit((values) =>
							saveMutation.mutate(values),
						)}
						className="space-y-4"
					>
						<FormField
							control={form.control}
							name="name"
							render={({ field }) => (
								<FormItem className="space-y-1.5">
									<FormLabel className="text-xs text-muted-foreground">
										Account name
									</FormLabel>
									<FormControl>
										<Input placeholder="Exness Standard" {...field} />
									</FormControl>
									<FormMessage className="text-xs text-warning" />
								</FormItem>
							)}
						/>
						<FormField
							control={form.control}
							name="broker"
							render={({ field }) => (
								<FormItem className="space-y-1.5">
									<FormLabel className="text-xs text-muted-foreground">
										Broker (optional)
									</FormLabel>
									<FormControl>
										<Input placeholder="Exness" {...field} />
									</FormControl>
									<FormMessage className="text-xs text-warning" />
								</FormItem>
							)}
						/>
						{account && !canChooseCurrency ? (
							<FixedCurrency account={account} />
						) : (
							<FormField
								control={form.control}
								name="currency"
								render={({ field }) => (
									<FormItem className="space-y-1.5">
										<FormLabel className="text-xs text-muted-foreground">
											Account currency
										</FormLabel>
										<FormControl>
											<CurrencySelect
												label="Account currency"
												value={field.value}
												onChange={field.onChange}
											/>
										</FormControl>
										<p className="text-xs text-muted-foreground">
											It is fixed after the first trade or deposit.
										</p>
										<FormMessage className="text-xs text-warning" />
									</FormItem>
								)}
							/>
						)}
						<FormField
							control={form.control}
							name="timezone"
							render={({ field }) => (
								<FormItem className="space-y-1.5">
									<FormLabel className="text-xs text-muted-foreground">
										Timezone
									</FormLabel>
									<FormControl>
										<Input
											list={TIMEZONE_LIST_ID}
											placeholder="Asia/Bangkok"
											{...field}
										/>
									</FormControl>
									<datalist id={TIMEZONE_LIST_ID}>
										{Intl.supportedValuesOf("timeZone").map((zone) => (
											<option key={zone} value={zone} />
										))}
									</datalist>
									<p className="text-xs text-muted-foreground">
										Daily reviews use this timezone to decide where a day ends.
									</p>
									<FormMessage className="text-xs text-warning" />
								</FormItem>
							)}
						/>
						{saveMutation.isError && (
							<p role="alert" className="text-sm text-warning">
								{saveMutation.error.message}
							</p>
						)}
						<DialogFooter className="gap-2">
							<Button
								type="button"
								variant="outline"
								onClick={() => onOpenChange(false)}
								disabled={saveMutation.isPending}
							>
								Cancel
							</Button>
							<Button type="submit" disabled={saveMutation.isPending}>
								{saveMutation.isPending ? "Saving…" : "Save account"}
							</Button>
						</DialogFooter>
					</form>
				</Form>
			</DialogContent>
		</Dialog>
	);
}
