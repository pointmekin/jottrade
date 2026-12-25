import { createFileRoute } from "@tanstack/react-router";
import { BrokerConnections } from "@/components/broker/broker-connections";
import { pageTitle } from "@/lib/page-title";

export const Route = createFileRoute("/_authenticated/settings/brokers")({
	head: pageTitle("Brokers"),
	component: BrokerConnections,
});
