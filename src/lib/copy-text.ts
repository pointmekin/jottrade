/** Copies text. A page on plain HTTP has no `navigator.clipboard`, except on localhost. */
export async function copyText(text: string): Promise<void> {
	if (navigator.clipboard) return navigator.clipboard.writeText(text);
	const write = (event: ClipboardEvent) => {
		event.preventDefault();
		event.clipboardData?.setData("text/plain", text);
	};
	// Safari copies only when something is selected.
	const selected = document.createElement("span");
	selected.textContent = ".";
	document.body.append(selected);
	getSelection()?.selectAllChildren(selected);
	document.addEventListener("copy", write);
	try {
		if (!document.execCommand("copy")) throw new Error("Could not copy.");
	} finally {
		document.removeEventListener("copy", write);
		selected.remove();
	}
}
