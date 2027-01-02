import { Drawing } from "./picture-parts";

const Passage = {
	Open: "open",
	Optional: "optional",
	Closed: "closed",
	/** From the AI tool to the journal. */
	ClosedBack: "closed-back",
} as const;
type Passage = (typeof Passage)[keyof typeof Passage];

const ROWS: { name: string; passage: Passage }[] = [
	{ name: "Trades, results and balances", passage: Passage.Open },
	{ name: "Rules, strategies and tags", passage: Passage.Open },
	{ name: "Notes, if you allow it", passage: Passage.Optional },
	{ name: "Accounts you didn't pick", passage: Passage.Closed },
	{ name: "Screenshots", passage: Passage.Closed },
	{ name: "Broker keys", passage: Passage.Closed },
	{ name: "Edits and orders", passage: Passage.ClosedBack },
];

const LABEL =
	"Your AI tool gets the trades, results, balances, rules, strategies and tags of the accounts you pick. It gets your notes only if you allow it. Other accounts, screenshots and broker keys stay in JotTrade. The AI tool cannot edit your journal or place orders.";

const ROW = 46;
const TOP = 44;
const WALL = 6;

type Places = { width: number; line: number; wall: number };

function Way({ passage, width, line, wall }: Places & { passage: Passage }) {
	if (passage === Passage.Open)
		return (
			<path
				d={`M${line} 0H${width - 2}m-7-6 7 6-7 6`}
				className="stroke-foreground"
			/>
		);
	if (passage === Passage.Optional)
		return (
			<>
				<path
					d={`M${line} 0H${width - 2}`}
					strokeDasharray="2 6"
					className="stroke-pen"
				/>
				<path d={`M${width - 9}-6l7 6-7 6`} className="stroke-pen" />
			</>
		);
	if (passage === Passage.Closed)
		return (
			<path d={`M${line} 0H${wall - 8}m0-6v12`} className="stroke-faint" />
		);
	return (
		<path
			d={`M${width - 2} 0H${wall + WALL + 8}m0-6v12`}
			className="stroke-faint"
		/>
	);
}

/** The wall has an opening where something goes through. */
const isWall = (passage: Passage) =>
	passage === Passage.Closed || passage === Passage.ClosedBack;

const Gate = ({ className, ...places }: Places & { className: string }) => (
	<Drawing
		label={LABEL}
		width={places.width}
		height={TOP + ROWS.length * ROW}
		className={className}
	>
		<text y={16} className="fill-muted-foreground text-[15px]">
			JotTrade
		</text>
		<text
			x={places.width}
			y={16}
			textAnchor="end"
			className="fill-muted-foreground text-[15px]"
		>
			Your AI tool
		</text>
		{ROWS.map(({ name, passage }, index) => (
			<g key={name} transform={`translate(0 ${TOP + index * ROW + ROW / 2})`}>
				{isWall(passage) && (
					<rect
						x={places.wall}
						y={-ROW / 2}
						width={WALL}
						height={ROW}
						className="fill-edge"
					/>
				)}
				<text y={5} className="fill-foreground text-[15px]">
					{name}
				</text>
				<g
					className="fill-none"
					strokeWidth={1.5}
					strokeLinecap="round"
					strokeLinejoin="round"
				>
					<Way passage={passage} {...places} />
				</g>
			</g>
		))}
	</Drawing>
);

/** What goes from the journal to the AI tool, and what stops. */
export const AccessPicture = () => (
	<>
		<Gate width={700} line={236} wall={452} className="max-md:hidden" />
		<Gate width={340} line={212} wall={268} className="md:hidden" />
	</>
);
