export const Broker = {
	Exness: "EXNESS",
	Binance: "BINANCE",
} as const;
export type Broker = (typeof Broker)[keyof typeof Broker];

export const BROKER_INFO: Record<Broker, { name: string; history: string }> = {
	[Broker.Exness]: { name: "Exness", history: "30 days" },
	[Broker.Binance]: { name: "Binance", history: "3 months" },
};
