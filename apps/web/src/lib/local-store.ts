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

/**
 * The storage key of a value: the site's prefix, the value's name and the
 * version of its stored shape, as in `megacharged.map.found.v1`.
 */
export const storageKey = (name: string, version: number) =>
	`megacharged.${name}.v${version}`;

export interface LocalStoreOptions<T> {
	/** The tab's storage events. The page's window by default. */
	events?: () => StorageEvents;
	/**
	 * Keys an earlier build kept this value under, in the same shape. When the
	 * current key holds nothing, the first of them that does is moved to it,
	 * so a reader keeps what they saved before.
	 */
	formerKeys?: readonly string[];
	/**
	 * Whether a value is worth keeping. One that is not, such as the usual
	 * settings or an empty list, is taken out of storage instead.
	 */
	keep: (value: T) => boolean;
	/** What the value is, such as "map.found". One key holds one value, as JSON. */
	name: string;
	/** Turns the stored text, or null when there is none, into a value. */
	parse: (text: string | null) => T;
	/** The storage to keep the value in. The browser's localStorage by default. */
	storage?: () => KeyValueStorage;
	/**
	 * The version of the stored shape. A new shape takes the next number, so
	 * text an older build wrote is never read as the new shape; list the old
	 * key in `formerKeys` only when its text still parses.
	 */
	version: number;
}

export interface LocalStore<T> {
	/** The storage key the value lives under. */
	key: string;
	/** The kept value. The same object until the stored text changes. */
	read: () => T;
	/** Calls the listener on every change, in this tab or another one. */
	subscribe: (listener: () => void) => () => void;
	write: (value: T) => void;
}

/** Moves the first former key that holds text to `key`, when `key` is empty. */
const moveFormer = (
	store: KeyValueStorage,
	key: string,
	formerKeys: readonly string[]
) => {
	if (store.getItem(key) !== null) {
		return;
	}
	for (const former of formerKeys) {
		const text = store.getItem(former);
		if (text !== null) {
			store.setItem(key, text);
			store.removeItem(former);
			return;
		}
	}
};

/**
 * A value the browser keeps for the reader, shared by every open tab: map
 * settings, filters and found marks live here, with no account. It reads like
 * an external store for React's useSyncExternalStore. When storage is switched
 * off, the value still changes, but only for this page.
 */
export function localStore<T>({
	events = () => window,
	formerKeys = [],
	keep,
	name,
	parse,
	storage = () => window.localStorage,
	version,
}: LocalStoreOptions<T>): LocalStore<T> {
	const key = storageKey(name, version);
	const listeners = new Set<() => void>();
	let cachedText: string | null | undefined;
	let cached = parse(null);
	let moved = formerKeys.length === 0;

	const read = (): T => {
		let text: string | null;
		try {
			const store = storage();
			if (!moved) {
				moved = true;
				moveFormer(store, key, formerKeys);
			}
			text = store.getItem(key);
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
			if (!moved) {
				// Written before ever read: the former text is out of date.
				moved = true;
				for (const former of formerKeys) {
					storage().removeItem(former);
				}
			}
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
		// Back or Forward brought this page out of the browser's back-forward
		// cache: it slept through every change made meanwhile (another tab
		// hears no storage event while frozen), so read the storage again.
		const onShow = (event: Event) => {
			if ((event as PageTransitionEvent).persisted) {
				listener();
			}
		};
		target.addEventListener("storage", onStorage);
		target.addEventListener("pageshow", onShow);
		return () => {
			listeners.delete(listener);
			target.removeEventListener("storage", onStorage);
			target.removeEventListener("pageshow", onShow);
		};
	};

	return { key, read, subscribe, write };
}
