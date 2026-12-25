import { createFileRoute } from "@tanstack/react-router";
import { AccountRequired } from "@/components/account/account-required";
import { ReviewPreferences } from "@/components/reviews/review-preferences";
import { SettingsSection } from "@/components/settings/settings-section";
import { pageTitle } from "@/lib/page-title";

export const Route = createFileRoute("/_authenticated/settings/reviews")({
	head: pageTitle("Review settings"),
	component: ReviewSettings,
});

function ReviewSettings() {
	return (
		<SettingsSection title="Reviews">
			<AccountRequired>{() => <ReviewPreferences />}</AccountRequired>
		</SettingsSection>
	);
}
