import { buildReport, sendReport } from "./error-report";

/**
 * Reports of the 3D viewer: a model or a texture that did not load, or a
 * WebGL context the browser took away. The reader sees the record's still
 * then, so without a report nobody would know. Each model sends one report of
 * a kind per tab, and a tab a few at most, so a dead file server does not
 * flood the log.
 */

export type ModelTrouble = "model" | "texture" | "webgl";

/** Reports of the viewer one tab sends at most, reloads included. */
export const MODEL_REPORTS_PER_TAB = 5;

/** Where the tab keeps what it has sent. */
export const MODEL_REPORTS_KEY = "mc-model-reports";

type TabStorage = Pick<Storage, "getItem" | "setItem">;

const tabStorage = (): TabStorage | undefined => {
	try {
		return window.sessionStorage;
	} catch {
		// Storage turned off for the site.
	}
};

const readSent = (storage: TabStorage | undefined): string[] => {
	try {
		const kept: unknown = JSON.parse(
			storage?.getItem(MODEL_REPORTS_KEY) ?? "[]"
		);
		return Array.isArray(kept)
			? kept.filter((key) => typeof key === "string")
			: [];
	} catch {
		return [];
	}
};

/**
 * Lets each key through once per tab, and MODEL_REPORTS_PER_TAB keys in all.
 * Where sessionStorage is blocked it holds until the page is reloaded.
 */
export function createModelGate(
	storage: () => TabStorage | undefined = tabStorage
) {
	const sent = new Set<string>();
	return (key: string): boolean => {
		for (const kept of readSent(storage())) {
			sent.add(kept);
		}
		if (sent.has(key) || sent.size >= MODEL_REPORTS_PER_TAB) {
			return false;
		}
		sent.add(key);
		try {
			storage()?.setItem(MODEL_REPORTS_KEY, JSON.stringify([...sent]));
		} catch {
			// Full or blocked; this page still remembers.
		}
		return true;
	};
}

const WHAT: Record<ModelTrouble, string> = {
	model: "The 3D model did not load",
	texture: "A texture of the 3D model did not load",
	webgl: "WebGL context lost",
};

/** The model's path and version, without the file server's name. */
export function modelPath(url: string): string {
	try {
		const { pathname, search } = new URL(url, "http://localhost");
		return `${pathname}${search}`;
	} catch {
		return url;
	}
}

/** The thrown error, or an error that says what happened when it was none (a loader's event). */
export const troubleOf = (kind: ModelTrouble, error?: unknown): Error =>
	error instanceof Error ? error : new Error(WHAT[kind]);

const gate = createModelGate();

/** Sends one report for a model in trouble, unless this tab already did. */
export function reportModelTrouble(
	kind: ModelTrouble,
	url: string,
	error?: unknown
): void {
	const model = modelPath(url);
	if (gate(`${kind} ${model}`)) {
		sendReport(buildReport(kind, troubleOf(kind, error), model));
	}
}
