import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { ImportHistory } from "@/components/journal/import-history";
import { AiConnections } from "@/components/settings/ai-connections";
import { DataExport } from "@/components/settings/data-export";
import { DeletedTrades } from "@/components/settings/deleted-trades";
import { ImportFormats } from "@/components/settings/import-formats";
import { SettingsSection } from "@/components/settings/settings-section";
import { pageTitle } from "@/lib/page-title";

const dataSearchSchema = z.object({
	/** The import whose records are open. */
	batch: z.uuid().optional().catch(undefined),
});

export const Route = createFileRoute("/_authenticated/settings/data")({
	validateSearch: dataSearchSchema,
	head: pageTitle("Your data"),
	component: DataPage,
});

function DataPage() {
	const { batch } = Route.useSearch();
	const navigate = Route.useNavigate();
	return (
		<SettingsSection title="Your data">
			<ImportHistory
				batchId={batch}
				onBatchChange={(next) => navigate({ search: { batch: next } })}
			/>
			<ImportFormats />
			<DeletedTrades />
			<AiConnections />
			<DataExport />
		</SettingsSection>
	);
}
