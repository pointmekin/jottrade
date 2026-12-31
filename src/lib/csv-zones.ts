import { zoneName } from "./csv-format";

const deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
export const ZONES = [
	...new Set([deviceZone, "UTC", ...Intl.supportedValuesOf("timeZone")]),
].map((zone) => [zone, zoneName(zone)] as const);
