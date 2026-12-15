import { readFileSync } from "node:fs";
import type { ErrorHandler, MiddlewareHandler } from "hono";
import { HTTPException } from "hono/http-exception";

/**
 * One id per API request, so a report from a reader can be matched with the
 * API's own log line. The web server may send its own id in this header; the
 * API answers with the id it used in the same header.
 */
export const REQUEST_ID_HEADER = "x-request-id";

/**
 * The anonymous id of the browser tab a read came from (apps/web/src/lib/
 * session-id.ts): random, kept in the tab's sessionStorage, never a cookie.
 * Logged beside the request id so one visit's reads and error reports can be
 * found together.
 */
export const SESSION_HEADER = "x-session-id";

/** What the API says its build is when it does not run from a production image. */
export const DEV_BUILD = "development";

/** At most 64 letters, digits, dots, underscores and dashes. */
const SANE_ID = /^[A-Za-z0-9._-]{1,64}$/;

/** Longest path written to the log, so one odd request cannot flood it. */
const PATH_MAX = 200;

/** The id sent with a request when it is safe to log as it is, else nothing. */
export const sanitizeRequestId = (
	value: string | null | undefined
): string | undefined => (value && SANE_ID.test(value) ? value : undefined);

/**
 * The build the API runs: the web app's Next build id. The box builds the API
 * and the web app into one image from one commit, so both log the same build,
 * and it is the one https://mc.jiaweing.com/version.json shows. Outside a
 * production image it is "development".
 */
export function serverBuild(
	file: URL = new URL("../../web/.next/BUILD_ID", import.meta.url)
): string {
	if (process.env.NODE_ENV !== "production") {
		return DEV_BUILD;
	}
	try {
		return readFileSync(file, "utf8").trim() || DEV_BUILD;
	} catch {
		return DEV_BUILD;
	}
}

declare module "hono" {
	interface ContextVariableMap {
		/** This request's id, set by traceRequests. */
		requestId: string;
	}
}

export interface TraceOptions {
	build: string;
	/** Where each JSON line goes; stdout unless a test catches them. */
	write?: (line: string) => void;
}

const toStdout = (line: string) => {
	console.log(line);
};

/** The path only: a query string can carry what does not belong in a log. */
const logPath = (path: string): string => path.slice(0, PATH_MAX);

/**
 * Gives every request an id, sends it back in the x-request-id header and
 * writes one JSON line per request to stdout once the answer is ready, with
 * the tab's session id when the browser sent a sane one.
 */
export const traceRequests =
	({ build, write = toStdout }: TraceOptions): MiddlewareHandler =>
	async (c, next) => {
		const id =
			sanitizeRequestId(c.req.header(REQUEST_ID_HEADER)) ?? crypto.randomUUID();
		c.set("requestId", id);
		const session = sanitizeRequestId(c.req.header(SESSION_HEADER));
		const ts = new Date().toISOString();
		const started = performance.now();
		let status = 500;
		try {
			await next();
			({ status } = c.res);
			c.header(REQUEST_ID_HEADER, id);
		} finally {
			write(
				JSON.stringify({
					build,
					id,
					kind: "request",
					method: c.req.method,
					ms: Math.round(performance.now() - started),
					path: logPath(c.req.path),
					session,
					status,
					ts,
				})
			);
		}
	};

/**
 * The API's answer to an error no route handled: one JSON line with the
 * stack, and a 500 that names the request id, so a reader can pass it on.
 */
export const traceErrors =
	({ build, write = toStdout }: TraceOptions): ErrorHandler =>
	(error, c) => {
		if (error instanceof HTTPException && error.status < 500) {
			return error.getResponse();
		}
		const id = c.get("requestId") ?? crypto.randomUUID();
		write(
			JSON.stringify({
				build,
				error: error.message,
				id,
				kind: "error",
				method: c.req.method,
				path: logPath(c.req.path),
				stack: error.stack,
				ts: new Date().toISOString(),
			})
		);
		return c.json({ error: "server error", id }, 500, {
			[REQUEST_ID_HEADER]: id,
		});
	};
