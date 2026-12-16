import {
	CLIENT_ERROR_PATH,
	type ClientErrorReport,
	cut,
	FIELD_MAX,
	type ReportSource,
} from "./client-error";
import { sessionId, shortId } from "./session-id";
import { trail } from "./trail";

/**
 * The browser side of error reports (see lib/client-error.ts): a fresh id for
 * each error, the tab's anonymous session id (lib/session-id.ts) and last
 * steps (lib/trail.ts), a plain description of the device, the report sent
 * once, and the text the "Copy details" button copies.
 */

/** Reports of one kind a page load sends at most. */
export const REPORTS_PER_LOAD = 5;

let pageBuild: string | undefined;

/**
 * The build the page came from, handed over by the root layout (see
 * components/error-reporter.tsx). The root error page has no layout around
 * it, so it reads what the layout left here.
 */
export const rememberBuild = (build: string) => {
	pageBuild = build;
};

export const reportBuild = (): string | undefined => pageBuild;

/** A new error id: 12 characters, short enough to read out. */
export const newErrorId = (): string => shortId();

interface NavigatorWithData extends Navigator {
	userAgentData?: { platform?: string };
}

/** User agent, viewport and platform in one line. No names, no addresses. */
export function describeDevice(): string {
	const nav = navigator as NavigatorWithData;
	const platform = nav.userAgentData?.platform || nav.platform || "unknown";
	const viewport = `${window.innerWidth}x${window.innerHeight} @${window.devicePixelRatio}x`;
	return `${nav.userAgent} | ${viewport} | ${platform}`;
}

/** What the thrown value says, whatever was thrown. */
export function errorParts(error: unknown): {
	digest?: string;
	message: string;
	stack?: string;
} {
	if (error instanceof Error) {
		const { digest } = error as Error & { digest?: unknown };
		return {
			digest: typeof digest === "string" ? digest : undefined,
			message: error.message || error.name,
			stack: error.stack,
		};
	}
	return { message: String(error) || "unknown error" };
}

/**
 * The page's address without a search the address came with ("/db?q=..."):
 * what a reader typed is never sent.
 */
export function pageAddress(href: string): string {
	const url = new URL(href);
	if (url.searchParams.has("q")) {
		url.searchParams.delete("q");
	}
	return url.href;
}

/**
 * A report for an error just caught, with a fresh id. Long texts are cut here
 * already, so a very long stack cannot make the route turn the report away.
 */
export function buildReport(
	source: ReportSource,
	error: unknown,
	model?: string
): ClientErrorReport {
	const { digest, message, stack } = errorParts(error);
	return {
		...trail.fields(),
		build: reportBuild(),
		device: describeDevice(),
		digest,
		id: newErrorId(),
		message: cut(message, FIELD_MAX.message),
		model,
		session: sessionId(),
		source,
		stack: stack && cut(stack, FIELD_MAX.stack),
		url: cut(pageAddress(window.location.href), FIELD_MAX.url),
	};
}

/**
 * Sends a report and does not wait for it. keepalive lets it finish while the
 * reader leaves the page; a report that does not arrive is simply lost.
 */
export function sendReport(report: ClientErrorReport): void {
	fetch(CLIENT_ERROR_PATH, {
		body: JSON.stringify(report),
		headers: { "content-type": "application/json" },
		keepalive: true,
		method: "POST",
	}).catch(() => {
		// Offline or blocked: nothing more to do.
	});
}

/**
 * Lets each key through once, and at most `max` keys in all: the same error
 * thrown on every frame is sent once, and a page that keeps breaking stops
 * sending after a few.
 */
export function createReportGate(max: number = REPORTS_PER_LOAD) {
	const seen = new Set<string>();
	return (key: string): boolean => {
		if (seen.has(key) || seen.size >= max) {
			return false;
		}
		seen.add(key);
		return true;
	};
}

/** The text "Copy details" copies: enough to find the error in the logs. */
export function detailsText(report: ClientErrorReport): string {
	return [
		`Error id: ${report.id}`,
		report.digest ? `Error code: ${report.digest}` : null,
		report.build ? `Build: ${report.build}` : null,
		report.session ? `Session: ${report.session}` : null,
		`Page: ${report.url}`,
		`Device: ${report.device}`,
	]
		.filter((line) => line !== null)
		.join("\n");
}
