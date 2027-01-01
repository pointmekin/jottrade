import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { type FieldErrors, useForm } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Form } from "@/components/ui/form";
import { useCanChooseCurrency } from "@/hooks/use-currency-use";
import { AccountKind } from "@/lib/account";
import { DEFAULT_CURRENCY } from "@/lib/currency";
import { OverallLimitKind, overallLimitPatch } from "@/lib/overall-limit";
import { hasPropLimits } from "@/lib/prop-limits";
import { invalidateTradingDayQueries } from "@/lib/query-keys";
import { BreakevenUnit } from "@/lib/trade-outcome";
import { accountClock, deviceClock } from "@/lib/trading-day";
import {
	type AccountRecord,
	createAccount,
	updateAccount,
} from "@/server/portfolioActions";
import { AccountFormFields } from "./account-form-fields";
import {
	type AccountFormValues,
	accountFormSchema,
} from "./account-form-schema";

const hasLimitError = (errors: FieldErrors<AccountFormValues>) =>
	Boolean(
		errors.startingBalance ||
			errors.overallLossLimit ||
			errors.profitTarget ||
			errors.overallLimitStop ||
			errors.overallLimitStopBalance,
	);

const formValuesOf = (
	account: AccountRecord | null | undefined,
): AccountFormValues => ({
	name: account?.name ?? "",
	description: account?.description ?? "",
	kind: account?.kind ?? AccountKind.Real,
	currency: account?.currency ?? DEFAULT_CURRENCY,
	startingBalance: account?.startingBalance ?? "",
	overallLossLimit: account?.overallLossLimit ?? "",
	profitTarget: account?.profitTarget ?? "",
	overallLimitKind: account?.overallLimitKind ?? OverallLimitKind.Fixed,
	overallLimitStop: account?.overallLimitStop ?? "",
	overallLimitStopBalance: account?.overallLimitStopBalance ?? "",
	breakevenWithin: account?.breakevenWithin ?? "",
	breakevenUnit: account?.breakevenUnit ?? BreakevenUnit.Amount,
});

interface AccountFormDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	/** Present switches the dialog into edit mode. */
	account?: AccountRecord | null;
}

export function AccountFormDialog({
	open,
	onOpenChange,
	account,
}: AccountFormDialogProps) {
	const queryClient = useQueryClient();
	// The dialog has no DialogTrigger, so Radix cannot return focus on close.
	const openerRef = useRef<HTMLElement | null>(null);
	const [isLimitsOpen, setIsLimitsOpen] = useState(false);
	const [isBreakevenOpen, setIsBreakevenOpen] = useState(false);
	const form = useForm<AccountFormValues>({
		resolver: zodResolver(accountFormSchema),
		defaultValues: formValuesOf(null),
	});

	useEffect(() => {
		if (!open) return;
		form.reset(formValuesOf(account));
		setIsLimitsOpen(Boolean(account && hasPropLimits(account)));
		setIsBreakevenOpen(Boolean(account?.breakevenWithin));
	}, [open, account, form]);

	const canChooseCurrency = useCanChooseCurrency(account?.id, open);
	const clock = accountClock({
		timezone: account?.reviewTimezone ?? deviceClock().timeZone,
		dayEndsAt: account?.dayEndsAt,
	});
	const { timeZone } = clock;
	const saveMutation = useMutation({
		mutationFn: ({ currency, ...fields }: AccountFormValues) => {
			// A field that is hidden can hold a value that the server refuses.
			const values = { ...fields, ...overallLimitPatch(fields) };
			return account
				? updateAccount({
						data: {
							id: account.id,
							...values,
							timeZone,
							...(canChooseCurrency && { currency }),
						},
					})
				: createAccount({ data: { ...values, currency, timeZone } });
		},
		onSuccess: () => {
			// The breakeven setting changes every count of wins and losses.
			// A limit that moves can also give the account its time zone.
			invalidateTradingDayQueries(queryClient);
			toast.success(account ? "Account updated" : "Account created");
			onOpenChange(false);
		},
	});

	const errorMessage =
		saveMutation.error instanceof Error
			? saveMutation.error.message
			: "The account could not be saved. Please try again.";
	const submitLabel = account ? "Save changes" : "Create account";

	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				if (saveMutation.isPending) return;
				onOpenChange(next);
			}}
		>
			<DialogContent
				className="max-h-[calc(100dvh-2rem)] overflow-y-auto bg-card sm:max-w-md"
				onOpenAutoFocus={() => {
					openerRef.current = document.activeElement as HTMLElement | null;
				}}
				onCloseAutoFocus={(event) => {
					event.preventDefault();
					openerRef.current?.focus();
				}}
			>
				<DialogHeader>
					<DialogTitle>{account ? "Edit account" : "New account"}</DialogTitle>
					<DialogDescription>
						{account
							? "Update the name, description, type, currency, limits or breakeven range."
							: "Each account keeps its own trades, cash flows, and analytics."}
					</DialogDescription>
				</DialogHeader>
				<Form {...form}>
					<form
						onSubmit={form.handleSubmit(
							(values) => saveMutation.mutate(values),
							// A field in the closed group cannot show its error.
							(errors) => {
								if (hasLimitError(errors)) setIsLimitsOpen(true);
								if (errors.breakevenWithin) setIsBreakevenOpen(true);
							},
						)}
						className="space-y-4"
					>
						<AccountFormFields
							form={form}
							fixedAccount={account && !canChooseCurrency ? account : undefined}
							clock={clock}
							isLimitsOpen={isLimitsOpen}
							onLimitsToggle={setIsLimitsOpen}
							isBreakevenOpen={isBreakevenOpen}
							onBreakevenToggle={setIsBreakevenOpen}
						/>

						{saveMutation.isError && (
							<p role="alert" className="text-sm text-warning">
								{errorMessage}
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
								{saveMutation.isPending ? "Saving…" : submitLabel}
							</Button>
						</DialogFooter>
					</form>
				</Form>
			</DialogContent>
		</Dialog>
	);
}
