import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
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
import { useSyncResult } from "@/hooks/use-broker";
import { BROKER_INFO } from "@/lib/broker";
import {
	type BrokerConnectionView,
	type BrokerKeyInput,
	brokerKeySchemas,
} from "@/lib/broker-connection";
import { updateBrokerKey } from "@/server/brokerActions";
import { BrokerKeyInputs, BrokerKeySteps } from "./broker-key-fields";

export function UpdateKeyDialog({
	connection,
	open,
	onOpenChange,
}: {
	connection: BrokerConnectionView;
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="bg-card sm:max-w-md">
				<DialogHeader>
					<DialogTitle>Replace the API key</DialogTitle>
					<DialogDescription>
						For {BROKER_INFO[connection.broker].name} account{" "}
						{connection.externalAccountId}. The new key replaces the saved one.
					</DialogDescription>
				</DialogHeader>
				<BrokerKeySteps broker={connection.broker} />
				<UpdateKeyForm
					connection={connection}
					onDone={() => onOpenChange(false)}
				/>
			</DialogContent>
		</Dialog>
	);
}

function UpdateKeyForm({
	connection,
	onDone,
}: {
	connection: BrokerConnectionView;
	onDone: () => void;
}) {
	const showResult = useSyncResult();
	const form = useForm<BrokerKeyInput>({
		resolver: zodResolver(brokerKeySchemas[connection.broker]),
		defaultValues: { apiKey: "", privateKey: "" },
	});
	const update = useMutation({
		mutationFn: (key: BrokerKeyInput) =>
			updateBrokerKey({ data: { ...key, connectionId: connection.id } }),
		onSuccess: (result) => {
			showResult(result);
			onDone();
		},
	});
	return (
		<Form {...form}>
			<form
				onSubmit={form.handleSubmit((values) => update.mutate(values))}
				className="space-y-4"
			>
				<BrokerKeyInputs control={form.control} broker={connection.broker} />
				{update.isError && (
					<p role="alert" className="text-sm text-warning">
						{update.error.message}
					</p>
				)}
				<DialogFooter>
					<Button type="submit" disabled={update.isPending}>
						{update.isPending ? "Syncing…" : "Save and sync"}
					</Button>
				</DialogFooter>
			</form>
		</Form>
	);
}
