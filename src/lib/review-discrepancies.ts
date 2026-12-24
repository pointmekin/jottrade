type Fingerprinted = { id: number; executionFingerprint: string };
type Links<T> = readonly { includedInSnapshot: boolean; snapshot: T }[];

/** What the records of a review have now that its links did not freeze. */
export function reviewChanges(review: {
	sources: {
		trades: readonly Fingerprinted[];
		flows: readonly Fingerprinted[];
	};
	tradeLinks: Links<Fingerprinted>;
	flowLinks: Links<Fingerprinted>;
}) {
	const trades = sourceDiscrepancies(review.sources.trades, review.tradeLinks);
	const flows = sourceDiscrepancies(review.sources.flows, review.flowLinks);
	const total = [trades, flows].reduce(
		(sum, { added, changed, removed }) => sum + added + changed + removed,
		0,
	);
	return { trades, flows, total };
}
export function sourceDiscrepancies<
	T extends { id: number; executionFingerprint: string },
>(
	current: readonly T[],
	links: readonly { includedInSnapshot: boolean; snapshot: T }[],
) {
	const frozen = new Map(
		links
			.filter((link) => link.includedInSnapshot)
			.map((link) => [link.snapshot.id, link.snapshot]),
	);
	const live = new Map(current.map((source) => [source.id, source]));
	return {
		added: current.filter((source) => !frozen.has(source.id)).length,
		changed: current.filter((source) => {
			const old = frozen.get(source.id);
			return old && old.executionFingerprint !== source.executionFingerprint;
		}).length,
		removed: [...frozen.keys()].filter((id) => !live.has(id)).length,
	};
}
