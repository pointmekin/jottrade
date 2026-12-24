import { useState } from "react";

/** True from the first open on, so that a closed section keeps the work that is not saved. */
export function useWasOpened(isOpen: boolean) {
	const [wasOpened, setWasOpened] = useState(isOpen);
	if (isOpen && !wasOpened) setWasOpened(true);
	return wasOpened || isOpen;
}
