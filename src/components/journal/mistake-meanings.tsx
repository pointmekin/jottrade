import { MISTAKES, mistakeLabel, mistakeMeaning } from "@/lib/trade";

/** The meaning of each mistake, also where no pointer can show the tooltip of an option. */
export function MistakeMeanings() {
	return (
		<details className="text-sm">
			<summary className="w-fit cursor-pointer rounded-sm text-muted-foreground hover:text-foreground pointer-coarse:py-2">
				What do the mistakes mean?
			</summary>
			<dl className="mt-2 space-y-1.5">
				{MISTAKES.map((word) => (
					<div key={word}>
						<dt className="inline font-medium">{mistakeLabel(word)}: </dt>
						<dd className="inline text-muted-foreground">
							{mistakeMeaning(word)}
						</dd>
					</div>
				))}
			</dl>
		</details>
	);
}
