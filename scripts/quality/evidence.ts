import type { Change } from "./changes";
import { ChangeStatus } from "./changes";

const UI_FILE =
	/^src\/(?:styles\.css$|components\/.+\.tsx$|routes\/(?!api\/).+\.tsx$)/;
const COMMENT = /<!--[\s\S]*?-->/g;
const IMAGE = /!\[[^\]]*\]\(\s*https:\/\/|<img\s[^>]*src=["']https:\/\//i;
const REASON = /^[\s>*-]*No visual change:[ \t]*(\S.*)$/im;

export const uiFiles = (changes: Change[]) =>
	changes
		.filter(({ status }) => status !== ChangeStatus.Deleted)
		.map(({ path }) => path)
		.filter((path) => UI_FILE.test(path));

/** A pull request that changes UI files shows pictures, or says why it has none. */
export function hasEvidence(body: string) {
	const visible = body.replaceAll(COMMENT, "");
	return IMAGE.test(visible) || REASON.test(visible);
}
