import { useDayClock } from "@/hooks/use-day-clock";
import { deviceClock } from "@/lib/trading-day";

/** The browser reads a typed time on the clock of the device, and the pages can show another zone. */
export function DeviceTimeHint({ portfolioId }: { portfolioId?: number }) {
	const { timeZone } = useDayClock(portfolioId);
	const device = deviceClock().timeZone;
	if (device === timeZone) return null;
	return (
		<p className="text-xs text-muted-foreground">
			{`Time of this device, ${device}. Your trading day uses ${timeZone}.`}
		</p>
	);
}
