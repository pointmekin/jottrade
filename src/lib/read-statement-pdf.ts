import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import { type ExnessStatement, parseExnessStatement } from "./exness-statement";

const PASSWORD_ERROR = "PasswordException";

/** Reads the PDF in the browser, so the file never leaves the device. */
export async function readStatementPdf(file: File): Promise<ExnessStatement> {
	// Keeps the PDF library out of the server bundle.
	if (import.meta.env.SSR) throw Error("A PDF is read in the browser.");
	const [pdfjs, data] = await Promise.all([
		import("pdfjs-dist/legacy/build/pdf.mjs"),
		file.arrayBuffer(),
	]);
	pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
	const task = pdfjs.getDocument({ data: new Uint8Array(data), verbosity: 0 });
	try {
		const document = await task.promise.catch((cause: Error) => {
			throw Error(
				cause.name === PASSWORD_ERROR
					? "This PDF has a password. Download the statement from Exness again."
					: "JotTrade cannot open this PDF. Download the statement from Exness again.",
			);
		});
		const pages = await Promise.all(
			Array.from({ length: document.numPages }, async (_, index) => {
				const page = await document.getPage(index + 1);
				const { items } = await page.getTextContent();
				return items.flatMap((item) =>
					"str" in item
						? [
								{
									text: item.str,
									x: item.transform[4],
									y: item.transform[5],
								},
							]
						: [],
				);
			}),
		);
		return parseExnessStatement(pages);
	} finally {
		await task.destroy();
	}
}
