import type { ReactNode } from "react";
import { AccountDeletion } from "@/components/profile/account-deletion";
import { PasswordSettings } from "@/components/profile/password-settings";
import { SessionSettings } from "@/components/profile/session-settings";
import { TwoFactorSettings } from "@/components/profile/two-factor-settings";
import { SectionHeading } from "@/components/section-heading";
import { authClient } from "@/lib/auth-client";
import { SettingsSection } from "./settings-section";

function Part({ title, children }: { title: string; children: ReactNode }) {
	return (
		<div className="grid gap-3 rounded-lg bg-card p-4">
			<SectionHeading title={title} />
			{children}
		</div>
	);
}

function Identity() {
	const user = authClient.useSession().data?.user;
	if (!user) return null;
	return (
		<div className="flex items-center gap-3">
			<div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-secondary text-base font-medium">
				{user.image ? (
					<img src={user.image} alt="" className="size-full object-cover" />
				) : (
					user.name?.charAt(0) || "U"
				)}
			</div>
			<div className="min-w-0">
				<p className="truncate font-medium">{user.name}</p>
				<p className="truncate text-muted-foreground">{user.email}</p>
			</div>
		</div>
	);
}

export function SecuritySettings() {
	return (
		<SettingsSection title="Profile and security">
			<Identity />
			<Part title="Password">
				<PasswordSettings />
			</Part>
			<Part title="Two-factor authentication">
				<TwoFactorSettings />
			</Part>
			<Part title="Sessions">
				<SessionSettings />
			</Part>
			<Part title="Delete account">
				<AccountDeletion />
			</Part>
		</SettingsSection>
	);
}
