import type { Change } from "./changes";
import { ChangeStatus } from "./changes";

const UI_FILE =
	/^src\/(?:styles\.css$|components\/.+\.tsx$|routes\/(?!api\/).+\.tsx$)/;
const COMMENT = /<!--[\s\S]*?-->/g;
const IMAGE = /!\[[^\]]*\]\(\s*https:\/\/|<img\s[^>]*src=["']https:\/\//i;
const LIST_MARK = /^[>*-]\s/;
const REASON = "no visual change:";

export const uiFiles = (changes: Change[]) =>
	changes
		.filter(({ status }) => status !== ChangeStatus.Deleted)
		.map(({ path }) => path)
		.filter((path) => UI_FILE.test(path));

function isReason(line: string) {
	const text = line.trim().replace(LIST_MARK, "").trim();
	return text.toLowerCase().startsWith(REASON) && text.length > REASON.length;
}

/** A pull request that changes UI files shows pictures, or says why it has none. */
export function hasEvidence(body: string) {
	const visible = body.replaceAll(COMMENT, "");
	return IMAGE.test(visible) || visible.split("\n").some(isReason);
}
