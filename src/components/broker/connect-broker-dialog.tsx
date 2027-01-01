import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/dialog";
import {
	Form,
	FormControl,
	FormField,
	FormItem,
	FormLabel,
	FormMessage,
} from "@/components/ui/form";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { useAccounts } from "@/hooks/use-accounts";
import { useBrokerConnections, useSyncResult } from "@/hooks/use-broker";
import { BROKER_INFO, Broker } from "@/lib/broker";
import {
	type ConnectBrokerInput,
	connectBrokerSchemas,
} from "@/lib/broker-connection";
import { QueryKey } from "@/lib/query-keys";
import { connectBroker } from "@/server/brokerActions";
import {
	BrokerKeyInputs,
	BrokerKeySteps,
	BrokerTextField,
} from "./broker-key-fields";

const NEW_ACCOUNT = "new";

/** What each broker sync covers, so a user of another product does not expect it. */
const SCOPE: Record<Broker, string> = {
	[Broker.Exness]: "JotTrade reads your trades, deposits and balance.",
	[Broker.Binance]:
		"JotTrade reads the trades, transfers and balance of your USD-M Futures account. Spot, COIN-M and options are not included.",
};

export function ConnectBrokerDialog({
	broker,
	trigger,
}: {
	broker: Broker;
	trigger: React.ReactNode;
}) {
	const [open, setOpen] = useState(false);
	const [isPending, setIsPending] = useState(false);
	return (
		<Dialog open={open} onOpenChange={(next) => !isPending && setOpen(next)}>
			<DialogTrigger asChild>{trigger}</DialogTrigger>
			<DialogContent className="max-h-[90vh] overflow-y-auto bg-card sm:max-w-md">
				<DialogHeader>
					<DialogTitle>Connect {BROKER_INFO[broker].name}</DialogTitle>
					<DialogDescription>
						{SCOPE[broker]} It has no function to place, change or close an
						order.
					</DialogDescription>
				</DialogHeader>
				<BrokerKeySteps broker={broker} />
				<ConnectForm
					broker={broker}
					onPendingChange={setIsPending}
					onClose={() => setOpen(false)}
				/>
			</DialogContent>
		</Dialog>
	);
}

function ConnectForm({
	broker,
	onPendingChange,
	onClose,
}: {
	broker: Broker;
	onPendingChange: (isPending: boolean) => void;
	onClose: () => void;
}) {
	const queryClient = useQueryClient();
	const { setActiveAccount } = useAccounts();
	const showResult = useSyncResult();
	const form = useForm<ConnectBrokerInput>({
		resolver: zodResolver(connectBrokerSchemas[broker]),
		defaultValues: {
			broker,
			accountId: "",
			apiKey: "",
			privateKey: "",
			portfolioId: null,
		},
	});
	const connect = useMutation({
		mutationFn: (data: ConnectBrokerInput) => connectBroker({ data }),
		onMutate: () => onPendingChange(true),
		onSettled: () => onPendingChange(false),
		onSuccess: async (result) => {
			await queryClient.invalidateQueries({ queryKey: [QueryKey.Accounts] });
			setActiveAccount(result.portfolioId);
			showResult(result);
			onClose();
		},
	});

	return (
		<Form {...form}>
			<form
				onSubmit={form.handleSubmit((values) => connect.mutate(values))}
				className="space-y-4"
			>
				{broker === Broker.Exness && (
					<BrokerTextField
						control={form.control}
						name="accountId"
						label="Exness account number"
						inputMode="numeric"
					/>
				)}
				<BrokerKeyInputs control={form.control} broker={broker} />
				<FormField
					control={form.control}
					name="portfolioId"
					render={({ field }) => (
						<FormItem className="space-y-1.5">
							<FormLabel className="text-xs text-muted-foreground">
								Save trades to
							</FormLabel>
							<TargetSelect value={field.value} onChange={field.onChange} />
							<FormMessage className="text-xs text-warning" />
						</FormItem>
					)}
				/>
				{connect.isError && (
					<p role="alert" className="text-sm text-warning">
						{connect.error.message}
					</p>
				)}
				<p className="text-xs text-muted-foreground">
					JotTrade encrypts the key before it saves it, and never shows it
					again. The first sync covers the last {BROKER_INFO[broker].history},
					which is all that {BROKER_INFO[broker].name} offers.
					{broker === Broker.Binance && " USDT and USDC count as US dollars."}
				</p>
				<DialogFooter className="gap-2">
					<Button
						type="button"
						variant="outline"
						disabled={connect.isPending}
						onClick={onClose}
					>
						Cancel
					</Button>
					<Button type="submit" disabled={connect.isPending}>
						{connect.isPending ? "Syncing…" : "Connect and sync"}
					</Button>
				</DialogFooter>
			</form>
		</Form>
	);
}

function TargetSelect({
	value,
	onChange,
}: {
	value: number | null;
	onChange: (value: number | null) => void;
}) {
	const { accountsInUse } = useAccounts();
	const connections = useBrokerConnections();
	const connected = new Set(
		connections.data?.map((connection) => connection.portfolioId),
	);
	return (
		<Select
			value={value === null ? NEW_ACCOUNT : String(value)}
			onValueChange={(next) =>
				onChange(next === NEW_ACCOUNT ? null : Number(next))
			}
		>
			<FormControl>
				<SelectTrigger className="w-full">
					<SelectValue />
				</SelectTrigger>
			</FormControl>
			<SelectContent>
				<SelectItem value={NEW_ACCOUNT}>A new JotTrade account</SelectItem>
				{accountsInUse
					.filter((account) => !account.isSample && !connected.has(account.id))
					.map((account) => (
						<SelectItem key={account.id} value={String(account.id)}>
							{account.name} · {account.currency}
						</SelectItem>
					))}
			</SelectContent>
		</Select>
	);
}
