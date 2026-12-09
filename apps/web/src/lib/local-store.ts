/** The part of the browser's storage a local store uses. */
export type KeyValueStorage = Pick<
	Storage,
	"getItem" | "removeItem" | "setItem"
>;

/** Where a local store hears that another tab changed its value. */
export type StorageEvents = Pick<
	EventTarget,
	"addEventListener" | "removeEventListener"
>;

export interface LocalStoreOptions<T> {
	/** The tab's storage events. The page's window by default. */
	events?: () => StorageEvents;
	/**
	 * Whether a value is worth keeping. One that is not, such as the usual
	 * settings or an empty list, is taken out of storage instead.
	 */
	keep: (value: T) => boolean;
	/** The storage key. One key holds one value, as JSON. */
	key: string;
	/** Turns the stored text, or null when there is none, into a value. */
	parse: (text: string | null) => T;
	/** The storage to keep the value in. The browser's localStorage by default. */
	storage?: () => KeyValueStorage;
}

export interface LocalStore<T> {
	/** The kept value. The same object until the stored text changes. */
	read: () => T;
	/** Calls the listener on every change, in this tab or another one. */
	subscribe: (listener: () => void) => () => void;
	write: (value: T) => void;
}

/**
 * A value the browser keeps for the reader, shared by every open tab: map
 * settings, filters and found marks live here, with no account. It reads like
 * an external store for React's useSyncExternalStore. When storage is switched
 * off, the value still changes, but only for this page.
 */
export function localStore<T>({
	events = () => window,
	keep,
	key,
	parse,
	storage = () => window.localStorage,
}: LocalStoreOptions<T>): LocalStore<T> {
	const listeners = new Set<() => void>();
	let cachedText: string | null | undefined;
	let cached = parse(null);

	const read = (): T => {
		let text: string | null;
		try {
			text = storage().getItem(key);
		} catch {
			return cached;
		}
		if (text !== cachedText) {
			cachedText = text;
			cached = parse(text);
		}
		return cached;
	};

	const write = (value: T) => {
		cached = value;
		cachedText = keep(value) ? JSON.stringify(value) : null;
		try {
			if (cachedText === null) {
				storage().removeItem(key);
			} else {
				storage().setItem(key, cachedText);
			}
		} catch {
			// Storage is switched off or full; the value lasts for this page only.
		}
		for (const listener of listeners) {
			listener();
		}
	};

	const subscribe = (listener: () => void) => {
		listeners.add(listener);
		const target = events();
		// Another tab changed it, or cleared the whole storage (key null).
		const onStorage = (event: Event) => {
			const changed = (event as StorageEvent).key;
			if (changed === key || changed === null) {
				listener();
			}
		};
		target.addEventListener("storage", onStorage);
		return () => {
			listeners.delete(listener);
			target.removeEventListener("storage", onStorage);
		};
	};

	return { read, subscribe, write };
}
