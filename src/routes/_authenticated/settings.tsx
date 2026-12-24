import { createFileRoute } from "@tanstack/react-router";
import { AppPageHeader, SectionHeading } from "@/components/app-page-header";
import { BrokerConnections } from "@/components/broker/broker-connections";
import { ModeToggle } from "@/components/mode-toggle";
import { ReviewPreferences } from "@/components/reviews/review-preferences";
import { DataExport } from "@/components/settings/data-export";
import { OnboardingGuide } from "@/components/settings/onboarding-guide";
import { RiskRulesSettings } from "@/components/settings/risk-rules-settings";
import { TradingAccounts } from "@/components/settings/TradingAccounts";
import { TagSettings } from "@/components/settings/tag-settings";

export const Route = createFileRoute("/_authenticated/settings")({
	component: RouteComponent,
	ssr: false,
});

function RouteComponent() {
	return (
		<div className="app-page">
			<main className="page-frame max-w-4xl">
				<AppPageHeader
					title="Settings"
					description="Set how the workspace behaves without changing the trading record beneath it."
					meta="Workspace preferences"
				/>
				<OnboardingGuide />
				<TradingAccounts />
				<BrokerConnections />
				<div className="mt-6">
					<ReviewPreferences />
				</div>
				<RiskRulesSettings />

				<TagSettings />

				<DataExport />

				<div className="rounded-lg border bg-card mt-6 space-y-4 p-5">
					<SectionHeading title="Appearance" detail="Local preference" />
					<div>
						<div className="flex items-center justify-between gap-5 py-2">
							<div>
								<p className="text-sm font-medium text-foreground">Theme</p>
								<p className="text-xs text-muted-foreground mt-0.5">
									Switch between light and dark mode.
								</p>
							</div>
							<ModeToggle />
						</div>
					</div>
				</div>
			</main>
		</div>
	);
}
