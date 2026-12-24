import { createFileRoute } from "@tanstack/react-router";
import { BrokerConnections } from "@/components/broker/broker-connections";

export const Route = createFileRoute("/_authenticated/settings/brokers")({
	component: BrokerConnections,
});
