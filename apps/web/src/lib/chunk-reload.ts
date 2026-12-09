/**
 * Recovery from a failed script chunk. A tab that stays open while a new
 * build ships keeps its old HTML, and the old chunk files are gone, so the
 * next chunk request fails in the browser. The page then reloads once to get
 * the new build. A sessionStorage flag stops a reload loop: a failure while
 * the flag is set does nothing, and the flag is cleared once a page has
 * loaded and stayed free of chunk failures for a while.
 */

export const CHUNK_RELOAD_KEY = "megacharged:chunk-reload";
/** How long a loaded page must stay free of chunk failures to count as fine. */
export const CHUNK_SETTLE_MS = 10_000;

/** The part of an error or rejection event that the check reads. */
export interface ChunkEvent {
	error?: { message?: string; name?: string } | null;
	message?: string;
	reason?: { message?: string; name?: string } | null;
	target?: {
		href?: string;
		rel?: string;
		src?: string;
		tagName?: string;
	} | null;
}

/** The part of `window` that the recovery uses; tests pass a stand-in. */
export interface ReloadEnv {
	addEventListener: (
		type: string,
		listener: (event: ChunkEvent) => void,
		capture?: boolean
	) => void;
	document: { readyState: string };
	location: { reload: () => void };
	sessionStorage: Pick<Storage, "getItem" | "removeItem" | "setItem">;
	setTimeout: (handler: () => void, ms: number) => unknown;
}

/**
 * Installs the recovery on a window. It is written into the page as an inline
 * script by its source text (see chunkReloadScript), so it must not use
 * anything from outside its own body: no imports and no module constants.
 */
export function installChunkReload(
	key: string,
	settleMs: number,
	env: ReloadEnv = window as unknown as ReloadEnv
): void {
	let failed = false;

	const isChunkFailure = (event: ChunkEvent): boolean => {
		const tag = event.target?.tagName;
		if (
			tag === "SCRIPT" ||
			(tag === "LINK" && event.target?.rel === "stylesheet")
		) {
			const url = event.target?.src ?? event.target?.href ?? "";
			return url.includes("/_next/static/");
		}
		const cause = event.reason ?? event.error;
		const text = `${cause?.name ?? ""} ${cause?.message ?? event.message ?? ""}`;
		// biome-ignore lint/performance/useTopLevelRegex: this function is inlined into the page by its source text, so the pattern has to live inside it
		return /ChunkLoadError|Loading (CSS )?chunk \S+ failed|Failed to load chunk|dynamically imported module|Importing a module script failed/i.test(
			text
		);
	};

	const recover = (event: ChunkEvent): void => {
		if (!isChunkFailure(event)) {
			return;
		}
		failed = true;
		try {
			if (env.sessionStorage.getItem(key)) {
				return;
			}
			env.sessionStorage.setItem(key, "1");
		} catch {
			/* Without sessionStorage a loop cannot be ruled out, so no reload. */
			return;
		}
		env.location.reload();
	};

	const settle = (): void => {
		env.setTimeout(() => {
			if (failed) {
				return;
			}
			try {
				env.sessionStorage.removeItem(key);
			} catch {
				/* Nothing was stored, so nothing to clear. */
			}
		}, settleMs);
	};

	/* Capture phase: a failed <script> or stylesheet fires an error that does not bubble. */
	env.addEventListener("error", recover, true);
	env.addEventListener("unhandledrejection", recover);
	if (env.document.readyState === "complete") {
		settle();
	} else {
		env.addEventListener("load", settle);
	}
}

/** Source of the inline script that installs the recovery before any chunk loads. */
export const chunkReloadScript = (): string =>
	`(${installChunkReload.toString()})(${JSON.stringify(CHUNK_RELOAD_KEY)},${CHUNK_SETTLE_MS})`;
