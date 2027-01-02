/// <reference types="bun" />
import { parseHTML } from "linkedom";

/**
 * A small browser for component tests: linkedom's document as the globals
 * React needs, plus the few browser APIs linkedom lacks (matchMedia,
 * IntersectionObserver, element boxes) as controllable stand-ins. Call
 * `installDom` before importing react-dom/client, and `removeDom` after the
 * tests: test files share their globals, and the next one may be about a page
 * without a browser.
 */

export interface TestDom {
	/** The element React renders into. */
	container: HTMLElement;
	document: Document;
	/** What `matchMedia` answers for a query; default false. */
	media: Map<string, boolean>;
	window: Window & typeof globalThis;
}

const globals = globalThis as Record<string, unknown>;

type ObserverCallback = (entries: IntersectionObserverEntry[]) => void;

/** Live stand-in observers; `intersect` reports to those watching a target. */
const observers = new Set<StandInIntersectionObserver>();

class StandInIntersectionObserver {
	readonly callback: ObserverCallback;
	readonly targets = new Set<Element>();

	constructor(callback: ObserverCallback) {
		this.callback = callback;
		observers.add(this);
	}
	disconnect(): void {
		this.targets.clear();
		observers.delete(this);
	}
	observe(target: Element): void {
		this.targets.add(target);
	}
	takeRecords(): [] {
		return [];
	}
	unobserve(target: Element): void {
		this.targets.delete(target);
	}
}

/** Tells every observer watching `target` that this share of it is visible. */
export function intersect(target: Element, ratio: number): void {
	for (const observer of observers) {
		if (observer.targets.has(target)) {
			observer.callback([
				{
					intersectionRatio: ratio,
					isIntersecting: ratio > 0,
					target,
				} as IntersectionObserverEntry,
			]);
		}
	}
}

/** Gives an element a fixed box, as layout would (linkedom has none). */
export function placeAt(element: Element, top: number, height: number): void {
	Object.defineProperty(element, "getBoundingClientRect", {
		configurable: true,
		value: () => ({ bottom: top + height, height, left: 0, top }),
	});
}

/** The globals `installDom` sets. */
const BROWSER_GLOBALS = [
	"window",
	"document",
	"navigator",
	"HTMLElement",
	"HTMLImageElement",
	"Node",
	"Event",
	"IntersectionObserver",
	"IS_REACT_ACT_ENVIRONMENT",
];

/** What those globals were before, until `removeDom` puts them back. */
let before: Map<string, PropertyDescriptor | undefined> | undefined;

/** Puts back the globals as they were before the first `installDom`. */
export function removeDom(): void {
	for (const [name, descriptor] of before ?? []) {
		Reflect.deleteProperty(globals, name);
		if (descriptor) {
			Object.defineProperty(globals, name, descriptor);
		}
	}
	before = undefined;
}

export function installDom(): TestDom {
	before ??= new Map(
		BROWSER_GLOBALS.map((name) => [
			name,
			Object.getOwnPropertyDescriptor(globals, name),
		])
	);
	const { document, window } = parseHTML(
		'<!doctype html><html><body><div id="root"></div></body></html>'
	) as unknown as { document: Document; window: Window & typeof globalThis };
	const media = new Map<string, boolean>();
	const matchMedia = (query: string) => ({
		addEventListener: () => undefined,
		matches: media.get(query) ?? false,
		media: query,
		removeEventListener: () => undefined,
	});
	Object.assign(window, { matchMedia });
	globals.window = window;
	globals.document = document;
	globals.navigator = { userAgent: "linkedom" };
	globals.HTMLElement = window.HTMLElement;
	globals.HTMLImageElement = window.HTMLImageElement;
	globals.Node = window.Node;
	globals.Event = window.Event;
	globals.IntersectionObserver = StandInIntersectionObserver;
	globals.IS_REACT_ACT_ENVIRONMENT = true;
	const container = document.getElementById("root") as HTMLElement;
	return { container, document, media, window };
}

/** Fires a DOM event that bubbles, with extra fields such as pointerType. */
export function fire(
	target: Element,
	type: string,
	fields: Record<string, unknown> = {}
): void {
	const EventClass = (globals.window as typeof globalThis).Event;
	const event = new EventClass(type, { bubbles: true, cancelable: true });
	for (const [key, value] of Object.entries(fields)) {
		Object.defineProperty(event, key, { value });
	}
	target.dispatchEvent(event);
}

export const wait = (ms: number): Promise<void> =>
	new Promise((resolve) => setTimeout(resolve, ms));
