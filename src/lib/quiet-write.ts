type FormLike = { control: object };

const writing = new WeakSet<object>();

/** A write that the app makes itself, so it is not typed work and starts no draft. */
export function writeQuietly({ control }: FormLike, write: () => void) {
	writing.add(control);
	try {
		write();
	} finally {
		writing.delete(control);
	}
}

export const isQuietWrite = ({ control }: FormLike) => writing.has(control);
