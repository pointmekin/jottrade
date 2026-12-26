import type { ReactNode } from "react";
import { ACCOUNT, ExnessButton, Label, Target } from "./statement-guide-shapes";

const MORE = { x: 446, y: 137, width: 24, height: 26 };

/** Exness opens each panel on top of this page. */
function AccountsPage({ isBehind = false }: { isBehind?: boolean }) {
	return (
		<g opacity={isBehind ? 0.3 : 1}>
			<Label x={16} y={24} size={14} isBold>
				Exness
			</Label>
			<line x1={0} x2={500} y1={38} y2={38} className="stroke-edge" />
			<Label x={24} y={74} size={18} isBold>
				My accounts
			</Label>
			<rect
				x={24}
				y={92}
				width={452}
				height={84}
				rx={6}
				className="fill-background stroke-edge"
			/>
			<Label x={36} y={114} size={10} isQuiet>
				MT5, Standard
			</Label>
			<Label x={112} y={114} size={10} isBold>
				{ACCOUNT}
			</Label>
			<Label x={36} y={156} size={17} isBold>
				1,000.00
			</Label>
			<Label x={114} y={156} size={10}>
				USD
			</Label>
			<ExnessButton x={176} y={137} width={52} height={26} isYellow>
				Trade
			</ExnessButton>
			<ExnessButton x={234} y={137} width={62} height={26}>
				Deposit
			</ExnessButton>
			<ExnessButton x={302} y={137} width={70} height={26}>
				Withdraw
			</ExnessButton>
			<ExnessButton x={378} y={137} width={62} height={26}>
				Transfer
			</ExnessButton>
			<ExnessButton {...MORE}>⋮</ExnessButton>
			<Label x={24} y={214} size={14} isBold>
				Archived accounts
			</Label>
			<rect
				x={24}
				y={228}
				width={452}
				height={50}
				rx={6}
				className="fill-background stroke-edge"
			/>
		</g>
	);
}

function OpenAccountMenu() {
	return (
		<>
			<AccountsPage />
			<Target {...MORE} />
		</>
	);
}

const SETTINGS = [
	"Standard account",
	"Trading password",
	"Max leverage",
	"Read-only access",
	"Nickname",
	"Statements",
];
const SETTING_HEIGHT = 33;

function OpenStatements() {
	return (
		<>
			<AccountsPage isBehind />
			<rect
				x={256}
				y={0}
				width={244}
				height={300}
				className="fill-background stroke-edge"
			/>
			<Label x={272} y={30} size={16} isBold>
				Settings
			</Label>
			<Label x={272} y={48} size={10} isQuiet>
				Account: {ACCOUNT}
			</Label>
			{SETTINGS.map((setting, index) => {
				const y = 86 + index * SETTING_HEIGHT;
				return (
					<g key={setting}>
						<circle cx={284} cy={y - 4} r={10} className="fill-field" />
						<Label x={304} y={y}>
							{setting}
						</Label>
						<Label x={480} y={y} anchor="end">
							›
						</Label>
					</g>
				);
			})}
			<Target
				x={270}
				y={70 + (SETTINGS.length - 1) * SETTING_HEIGHT}
				width={216}
				height={24}
			/>
		</>
	);
}

function ExnessDialog({
	title,
	height,
	children,
}: {
	title: string;
	height: number;
	children: ReactNode;
}) {
	return (
		<>
			<AccountsPage isBehind />
			<rect
				x={110}
				y={24}
				width={280}
				height={height}
				rx={8}
				className="fill-background stroke-edge"
			/>
			<Label x={128} y={52} size={15} isBold>
				{title}
			</Label>
			<Label x={128} y={69} size={10} isQuiet>
				Account: {ACCOUNT}
			</Label>
			<Label x={368} y={53} size={15} isQuiet>
				×
			</Label>
			{children}
		</>
	);
}

const DOWNLOAD_ROW = { x: 128, y: 158, width: 244, height: 44 };

function ChooseDownload() {
	return (
		<ExnessDialog title="Manage statements" height={196}>
			<rect
				x={128}
				y={84}
				width={244}
				height={64}
				rx={5}
				className="fill-background stroke-edge"
			/>
			<Label x={144} y={112}>
				Subscribe to daily and
			</Label>
			<Label x={144} y={128}>
				monthly statements
			</Label>
			<rect
				x={334}
				y={109}
				width={26}
				height={14}
				rx={7}
				className="fill-pressed"
			/>
			<circle cx={341} cy={116} r={5} className="fill-background" />
			<rect {...DOWNLOAD_ROW} rx={5} className="fill-background stroke-edge" />
			<Label x={144} y={184}>
				Download account statement
			</Label>
			<Label x={360} y={184} anchor="end">
				›
			</Label>
			<Target {...DOWNLOAD_ROW} />
		</ExnessDialog>
	);
}

function DateField({ children }: { children: string }) {
	return (
		<>
			<Label x={128} y={94}>
				Select a date range
			</Label>
			<rect
				x={128}
				y={102}
				width={244}
				height={26}
				rx={4}
				className="fill-background stroke-edge"
			/>
			<Label x={138} y={119}>
				{children}
			</Label>
		</>
	);
}

const DAYS = Array.from({ length: 21 }, (_, index) => index + 1);
const APPLY = { x: 314, y: 262, width: 48, height: 22 };

function ChooseDates() {
	return (
		<ExnessDialog title="Download account statement" height={262}>
			<DateField>Choose dates</DateField>
			<rect
				x={128}
				y={132}
				width={244}
				height={160}
				rx={6}
				className="fill-background stroke-edge"
			/>
			<Label x={142} y={153} size={12} isBold>
				First deposit – Today
			</Label>
			<rect
				x={140}
				y={164}
				width={220}
				height={86}
				rx={4}
				className="fill-field motion-safe:animate-in motion-safe:fade-in motion-safe:duration-700"
			/>
			{DAYS.map((day) => (
				<Label
					key={day}
					x={158 + ((day - 1) % 7) * 31}
					y={184 + Math.floor((day - 1) / 7) * 27}
					anchor="middle"
				>
					{day}
				</Label>
			))}
			<ExnessButton x={256} y={262} width={50} height={22}>
				Cancel
			</ExnessButton>
			<ExnessButton {...APPLY} isYellow>
				Apply
			</ExnessButton>
			<Target {...APPLY} />
		</ExnessDialog>
	);
}

const DOWNLOAD = { x: 290, y: 146, width: 82, height: 28 };

function PressDownload() {
	return (
		<ExnessDialog title="Download account statement" height={168}>
			<DateField>First deposit – Today</DateField>
			<ExnessButton {...DOWNLOAD} isYellow>
				Download
			</ExnessButton>
			<Target {...DOWNLOAD} />
			<g className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-6 motion-safe:fill-mode-both motion-safe:delay-1000 motion-safe:duration-500">
				<rect
					x={110}
					y={222}
					width={280}
					height={50}
					rx={6}
					className="fill-background stroke-edge"
				/>
				<rect
					x={122}
					y={233}
					width={24}
					height={28}
					rx={3}
					className="fill-field stroke-edge"
				/>
				<Label x={134} y={251} size={8} anchor="middle" isBold>
					PDF
				</Label>
				<Label x={158} y={251}>
					statement_12345678.pdf
				</Label>
			</g>
		</ExnessDialog>
	);
}

/** Drawn from the Exness Personal Area. When Exness moves a button, change the step and its picture together. */
export const STATEMENT_STEPS = [
	{
		title: "Open My accounts, then press ⋮",
		detail: "It is the last button on your account.",
		Scene: OpenAccountMenu,
	},
	{
		title: "Press Statements",
		detail: "It is the last line of the Settings panel.",
		Scene: OpenStatements,
	},
	{
		title: "Press Download account statement",
		detail: "You do not need the email subscription.",
		Scene: ChooseDownload,
	},
	{
		title: "Choose all your dates, then press Apply",
		detail: "Start before your first deposit and end today.",
		Scene: ChooseDates,
	},
	{
		title: "Press Download",
		detail: "Then put the PDF in the box below.",
		Scene: PressDownload,
	},
] as const;
