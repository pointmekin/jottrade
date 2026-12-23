import type { BrokerConnection } from "@/db/broker-connections";
import type {
	BrokerAccountSnapshot,
	BrokerSyncResult,
} from "@/lib/broker-connection";
import type { BrokerKey } from "./credentials";

export type BrokerIdentity = {
	externalAccountId: string;
	name: string;
	isDemo: boolean;
	currency: string;
};

export type SyncInput = {
	connection: BrokerConnection;
	key: BrokerKey;
	startedAt: number;
	/** The reporting currency of the JotTrade account. */
	reportingCurrency: string;
};

export type SyncCounts = Pick<
	BrokerSyncResult,
	"trades" | "accountEntries" | "needsReview"
>;

export type BrokerProvider = {
	/** Reads the account with the key. It throws a BrokerError when the key does not work. */
	identify(key: BrokerKey, accountId: string): Promise<BrokerIdentity>;
	sync(
		input: SyncInput,
	): Promise<{ counts: SyncCounts; account: BrokerAccountSnapshot }>;
};
