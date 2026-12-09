/**
 * Picks up a new build in a tab that stayed open across a deploy. The page
 * knows the build it was loaded with; /version.json says which build the
 * server runs now. The tab asks on focus, when it becomes visible again and
 * every few minutes. Once they differ, the next link click is a full page
 * load instead of a client-side move, and a hidden tab reloads quietly. Text
 * the visitor typed is never thrown away: while a field holds typed text the
 * tab keeps the old build and tries again later.
 *
 * chunk-reload.ts is the other half: one guarded reload when a script chunk
 * of the old build is already gone.
 */

export const VERSION_PATH = "/version.json";
/** How often an open tab asks for the build, in addition to focus and visibility. */
export const CHECK_EVERY_MS = 5 * 60_000;
/** Focus and visibility events come in bursts; one question per this gap. */
export const MIN_CHECK_GAP_MS = 30_000;
/** Holds the build a quiet reload went for, so a stale cache cannot loop it. */
export const VERSION_RELOAD_KEY = "megacharged:version-reload";
/** The build id next dev reports; a dev tab never reloads for a build. */
export const DEV_BUILD = "development";

/** Reads the build id out of a /version.json body, or null when it has none. */
export function servedBuild(body: unknown): string | null {
	if (typeof body !== "object" || body === null) {
		return null;
	}
	const { build } = body as { build?: unknown };
	return typeof build === "string" && build.trim() !== "" ? build.trim() : null;
}

/** True when the server runs another build than the one the page came with. */
export function isNewBuild(loaded: string, served: string | null): boolean {
	if (!(served && loaded) || loaded === DEV_BUILD || served === DEV_BUILD) {
		return false;
	}
	return served !== loaded;
}

/** True when enough time has passed since the last question to ask again. */
export function dueForCheck(
	now: number,
	lastCheck: number | null,
	gap = MIN_CHECK_GAP_MS
): boolean {
	return lastCheck === null || now - lastCheck >= gap;
}

/** The parts of a click and its link that decide whether it is a plain move. */
export interface LinkClick {
	altKey: boolean;
	button: number;
	ctrlKey: boolean;
	defaultPrevented: boolean;
	link: {
		download: boolean;
		href: string;
		target: string;
	} | null;
	metaKey: boolean;
	shiftKey: boolean;
}

/**
 * The address to load in full for a plain same-site link click, or null when
 * the click is not one: another site, a new tab or window, a download, a jump
 * within the same page, or a click something else already handled.
 */
export function fullLoadTarget(
	click: LinkClick,
	current: string
): string | null {
	const { link } = click;
	if (
		!link ||
		click.defaultPrevented ||
		click.button !== 0 ||
		click.altKey ||
		click.ctrlKey ||
		click.metaKey ||
		click.shiftKey ||
		link.download ||
		(link.target !== "" && link.target !== "_self")
	) {
		return null;
	}
	let to: URL;
	let from: URL;
	try {
		from = new URL(current);
		to = new URL(link.href, from);
	} catch {
		return null;
	}
	if (to.origin !== from.origin) {
		return null;
	}
	const samePage = to.pathname === from.pathname && to.search === from.search;
	if (samePage && to.hash !== "") {
		return null;
	}
	return to.href;
}

/** A field the visitor can type into, as far as the check needs it. */
export interface TypedField {
	isConnected: boolean;
	isContentEditable?: boolean;
	textContent?: string | null;
	value?: string;
}

/**
 * Keeps the fields the visitor typed into (from input events) and says
 * whether any of them still holds text. Reading defaultValue would not work:
 * React keeps a controlled field's value attribute in step with its value.
 */
export function createTypingTracker() {
	const fields = new Set<TypedField>();
	return {
		hasText(): boolean {
			for (const field of fields) {
				if (!field.isConnected) {
					fields.delete(field);
					continue;
				}
				const text = field.isContentEditable
					? (field.textContent ?? "")
					: (field.value ?? "");
				if (text.trim() !== "") {
					return true;
				}
			}
			return false;
		},
		note(field: TypedField | null): void {
			if (
				field &&
				(typeof field.value === "string" || field.isContentEditable)
			) {
				fields.add(field);
			}
		},
	};
}

/** The part of the browser the watch uses; tests pass a stand-in. */
export interface WatchEnv {
	clearInterval: (id: unknown) => void;
	fetchBuild: () => Promise<string | null>;
	hasTypedText: () => boolean;
	isHidden: () => boolean;
	listen: (
		target: "document" | "window",
		type: string,
		listener: (event: unknown) => void,
		capture?: boolean
	) => () => void;
	load: (href: string) => void;
	now: () => number;
	readClick: (event: unknown) => LinkClick;
	reload: () => void;
	setInterval: (handler: () => void, ms: number) => unknown;
	storage: Pick<Storage, "getItem" | "setItem">;
	url: () => string;
}

/** Starts the watch for a page loaded with build `loaded`; returns a stop function. */
export function startVersionWatch(loaded: string, env: WatchEnv): () => void {
	let lastCheck: number | null = null;
	let asking = false;
	let newer: string | null = null;

	const quietReload = (): void => {
		if (!newer || env.hasTypedText()) {
			return;
		}
		try {
			if (env.storage.getItem(VERSION_RELOAD_KEY) === newer) {
				/* Already reloaded for this build and still got the old one. */
				return;
			}
			env.storage.setItem(VERSION_RELOAD_KEY, newer);
		} catch {
			/* Without sessionStorage a loop cannot be ruled out, so no reload. */
			return;
		}
		env.reload();
	};

	const check = async (): Promise<void> => {
		const now = env.now();
		if (asking || newer || !dueForCheck(now, lastCheck)) {
			return;
		}
		asking = true;
		lastCheck = now;
		try {
			const served = await env.fetchBuild();
			if (isNewBuild(loaded, served)) {
				newer = served;
				if (env.isHidden()) {
					quietReload();
				}
			}
		} catch {
			/* A failed question (offline, mid-deploy 502) waits for the next one. */
		} finally {
			asking = false;
		}
	};

	const onVisibility = (): void => {
		if (env.isHidden()) {
			quietReload();
		} else {
			check();
		}
	};

	const onClick = (event: unknown): void => {
		if (!newer || env.hasTypedText()) {
			return;
		}
		const href = fullLoadTarget(env.readClick(event), env.url());
		if (!href) {
			return;
		}
		(event as { preventDefault: () => void }).preventDefault();
		env.load(href);
	};

	const onHistory = (): void => {
		/* Back and forward have already changed the address; load it in full. */
		if (newer && !env.hasTypedText()) {
			env.reload();
		}
	};

	const stops = [
		env.listen("document", "visibilitychange", onVisibility),
		env.listen("window", "focus", () => {
			check();
		}),
		/* Capture phase, so this runs before the router's own link handler. */
		env.listen("document", "click", onClick, true),
		env.listen("window", "popstate", onHistory),
	];
	const interval = env.setInterval(() => {
		check();
	}, CHECK_EVERY_MS);

	return () => {
		for (const stop of stops) {
			stop();
		}
		env.clearInterval(interval);
	};
}
