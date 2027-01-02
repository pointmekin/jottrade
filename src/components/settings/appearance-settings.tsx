import { useTheme } from "@/components/theme-provider";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SettingsSection } from "./settings-section";

const THEMES = { system: "System", light: "Light", dark: "Dark" } as const;

export function AppearanceSettings() {
	const { theme, setTheme } = useTheme();
	return (
		<SettingsSection title="Appearance" isPanel>
			<div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
				<div>
					<p>Theme</p>
					<p className="text-xs text-muted-foreground">
						System follows your device. This browser remembers the choice.
					</p>
				</div>
				<SegmentedControl
					label="Theme"
					options={THEMES}
					value={theme}
					onChange={setTheme}
					className="w-56"
				/>
			</div>
		</SettingsSection>
	);
}
