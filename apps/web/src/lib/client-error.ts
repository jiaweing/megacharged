/**
 * Error reports the browser sends to /api/client-error when a page breaks,
 * so a reader's error id can be matched with a line in the web server's log.
 * No account, no address: what the page was, what broke, the steps before it
 * (lib/client-trail.ts), a plain description of the device and the tab's
 * random session id.
 */

import { type TrailFields, tidyTrail } from "./client-trail";

export const CLIENT_ERROR_PATH = "/api/client-error";

/** The largest report body the route reads. */
export const REPORT_MAX_BYTES = 16 * 1024;

/** An id, build, digest or session: at most 64 letters, digits, dots, underscores and dashes. */
const SANE_ID = /^[A-Za-z0-9._-]{1,64}$/;

/** Longest text kept of each field; the rest is cut off. */
export const FIELD_MAX = {
	device: 400,
	message: 1000,
	model: 300,
	stack: 8000,
	url: 600,
} as const;

/**
 * Which part of the site caught the error. The last three come from the 3D
 * viewer: a model that did not load, a texture of one that did not, and a
 * WebGL context the browser took away.
 */
export const REPORT_SOURCES = [
	"page",
	"root",
	"window",
	"promise",
	"model",
	"texture",
	"webgl",
] as const;
export type ReportSource = (typeof REPORT_SOURCES)[number];

export interface ClientErrorReport extends TrailFields {
	build?: string;
	/** User agent, viewport and platform, in one line. */
	device: string;
	digest?: string;
	id: string;
	message: string;
	/** The path of the 3D model's file, for a report of the viewer. */
	model?: string;
	/** The tab's anonymous id (lib/session-id.ts), to find its API reads too. */
	session?: string;
	source: ReportSource;
	stack?: string;
	url: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

export const cut = (value: string, max: number): string =>
	value.length > max ? value.slice(0, max) : value;

/** A string field cut to its limit; undefined when absent or blank, null when not a string. */
const text = (value: unknown, max: number): string | undefined | null => {
	if (value === undefined || value === null) {
		return;
	}
	if (typeof value !== "string") {
		return null;
	}
	const trimmed = value.trim();
	return trimmed ? cut(trimmed, max) : undefined;
};

/** An id-like field; undefined when absent, null when present but not sane. */
const idField = (value: unknown): string | undefined | null => {
	if (value === undefined || value === null || value === "") {
		return;
	}
	return typeof value === "string" && SANE_ID.test(value) ? value : null;
};

const isWebUrl = (value: string): boolean => {
	if (!URL.canParse(value)) {
		return false;
	}
	const { protocol } = new URL(value);
	return protocol === "http:" || protocol === "https:";
};

/**
 * The report in a request body, with every field checked and cut to size;
 * null when the body is not a report: no valid id, no message, a page that is
 * not a web address, an unknown source or a field of the wrong type. The
 * fields that only add to a report (model and trail) are left out when odd.
 */
export function parseClientError(body: unknown): ClientErrorReport | null {
	if (!isRecord(body)) {
		return null;
	}
	const id = idField(body.id);
	const build = idField(body.build);
	const digest = idField(body.digest);
	const session = idField(body.session);
	const message = text(body.message, FIELD_MAX.message);
	const stack = text(body.stack, FIELD_MAX.stack);
	const url = text(body.url, FIELD_MAX.url);
	const device = text(body.device, FIELD_MAX.device);
	const source = REPORT_SOURCES.find((known) => known === body.source);
	if (
		!(id && message && url && device && source) ||
		build === null ||
		digest === null ||
		session === null ||
		stack === null ||
		!isWebUrl(url)
	) {
		return null;
	}
	return {
		build,
		device,
		digest,
		id,
		message,
		model: text(body.model, FIELD_MAX.model) ?? undefined,
		session,
		source,
		stack,
		url,
		...tidyTrail(body),
	};
}

export interface RateLimit {
	/** Reports one key may send in a window. */
	limit: number;
	/** Keys kept before old windows are dropped. */
	maxKeys: number;
	windowMs: number;
}

/**
 * A plain fixed-window counter per key, kept in memory: true while the key
 * may send another report. A restart forgets every count.
 */
export function createRateLimiter({ limit, maxKeys, windowMs }: RateLimit) {
	const windows = new Map<string, { count: number; start: number }>();
	return (key: string, now: number): boolean => {
		const open = windows.get(key);
		if (open && now - open.start < windowMs) {
			open.count += 1;
			return open.count <= limit;
		}
		if (windows.size >= maxKeys) {
			for (const [stale, window] of windows) {
				if (now - window.start >= windowMs) {
					windows.delete(stale);
				}
			}
			if (windows.size >= maxKeys) {
				windows.clear();
			}
		}
		windows.set(key, { count: 1, start: now });
		return true;
	};
}
