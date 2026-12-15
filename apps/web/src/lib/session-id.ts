/**
 * An anonymous id for one browser tab, so the reports and API reads of one
 * visit can be found together in the logs. It is random, says nothing about
 * the reader, lives in sessionStorage (gone when the tab closes, kept across
 * a reload) and is never a cookie. Where sessionStorage is blocked, the id
 * lasts until the page is closed or reloaded.
 */

/** The header browser reads of the game API carry the id in (apps/server/src/trace.ts). */
export const SESSION_HEADER = "x-session-id";

/** Where the tab keeps its id. */
export const SESSION_KEY = "mc-session";

/** 12 letters, digits, underscores and dashes, as a new id is made. */
const SESSION_SHAPE = /^[A-Za-z0-9_-]{12}$/;

type TabStorage = Pick<Storage, "getItem" | "setItem">;

/** 12 random letters, digits, underscores and dashes, short enough to read out. */
export function shortId(): string {
	const bytes = new Uint8Array(9);
	crypto.getRandomValues(bytes);
	return btoa(String.fromCharCode(...bytes))
		.replaceAll("+", "-")
		.replaceAll("/", "_");
}

let pageSession: string | undefined;

const tabStorage = (): TabStorage | undefined => {
	try {
		return typeof window === "undefined" ? undefined : window.sessionStorage;
	} catch {
		// Storage turned off for the site.
	}
};

/**
 * This tab's id: the one sessionStorage holds, or a new one kept there. Never
 * throws; outside a browser it is undefined.
 */
export function sessionId(
	storage: TabStorage | undefined = tabStorage()
): string | undefined {
	if (typeof window === "undefined" && !storage) {
		return;
	}
	try {
		const kept = storage?.getItem(SESSION_KEY);
		if (kept && SESSION_SHAPE.test(kept)) {
			return kept;
		}
	} catch {
		// Storage blocked; the page keeps its own id below.
	}
	pageSession ??= shortId();
	try {
		storage?.setItem(SESSION_KEY, pageSession);
	} catch {
		// Full or blocked; the id still lasts for this page.
	}
	return pageSession;
}

/**
 * Fetch options for a browser read of the game API, with the tab's id in its
 * header. The API allows the header across origins and logs it beside the
 * request id.
 */
export function withSession(init: RequestInit = {}): RequestInit {
	const id = sessionId();
	if (!id) {
		return init;
	}
	const headers = new Headers(init.headers);
	headers.set(SESSION_HEADER, id);
	return { ...init, headers };
}
