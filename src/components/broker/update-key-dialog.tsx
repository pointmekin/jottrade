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
import {
	type BrokerConnectionView,
	type BrokerKeyInput,
	brokerKeySchema,
} from "@/lib/broker-connection";
import { updateBrokerKey } from "@/server/brokerActions";
import { BrokerKeySteps, BrokerTextField } from "./broker-key-fields";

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
					<DialogTitle>Update API key</DialogTitle>
					<DialogDescription>
						For Exness account {connection.externalAccountId}. The new key
						replaces the saved one.
					</DialogDescription>
				</DialogHeader>
				<BrokerKeySteps />
				<UpdateKeyForm
					connectionId={connection.id}
					onDone={() => onOpenChange(false)}
				/>
			</DialogContent>
		</Dialog>
	);
}

function UpdateKeyForm({
	connectionId,
	onDone,
}: {
	connectionId: number;
	onDone: () => void;
}) {
	const showResult = useSyncResult();
	const form = useForm<BrokerKeyInput>({
		resolver: zodResolver(brokerKeySchema),
		defaultValues: { apiKey: "", privateKey: "" },
	});
	const update = useMutation({
		mutationFn: (key: BrokerKeyInput) =>
			updateBrokerKey({ data: { ...key, connectionId } }),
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
				<BrokerTextField control={form.control} name="apiKey" label="API key" />
				<BrokerTextField
					control={form.control}
					name="privateKey"
					label="Private signing key"
					isSecret
				/>
				{update.isError && (
					<p role="alert" className="text-sm text-destructive">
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
