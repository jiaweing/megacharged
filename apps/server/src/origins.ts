import { cors } from "hono/cors";

import { REQUEST_ID_HEADER, SESSION_HEADER } from "./trace";

/**
 * Reads CORS_ORIGIN, a comma-separated list of web origins such as
 * "https://mc.jiaweing.com,http://localhost:3001". Each entry must be a bare
 * http or https origin (no path, no trailing slash), so a typo fails at startup
 * instead of silently blocking the site in the browser.
 */
export function parseOrigins(value: string): string[] {
	const origins = value
		.split(",")
		.map((entry) => entry.trim())
		.filter((entry) => entry.length > 0);
	if (origins.length === 0) {
		throw new Error("CORS_ORIGIN must name at least one web origin");
	}
	for (const origin of origins) {
		if (!URL.canParse(origin)) {
			throw new Error(`CORS_ORIGIN entry is not a URL: ${origin}`);
		}
		const parsed = new URL(origin);
		const isHttp = parsed.protocol === "http:" || parsed.protocol === "https:";
		if (!isHttp || parsed.origin !== origin) {
			throw new Error(
				`CORS_ORIGIN entry must be a bare http(s) origin like https://example.com: ${origin}`
			);
		}
	}
	return [...new Set(origins)];
}

/** How long a browser may reuse a preflight answer: two hours, Chrome's cap. */
export const PREFLIGHT_MAX_AGE = 7200;

/**
 * CORS for the web app: only the listed origins, with cookies for auth. The
 * page may send its tab's session id and read each answer's request id. A
 * browser keeps each preflight answer for two hours, so the session header
 * costs one extra request per address in that time.
 */
export const webCors = (origins: readonly string[]) =>
	cors({
		allowHeaders: ["Content-Type", "Authorization", SESSION_HEADER],
		allowMethods: ["GET", "POST", "OPTIONS"],
		credentials: true,
		exposeHeaders: [REQUEST_ID_HEADER],
		maxAge: PREFLIGHT_MAX_AGE,
		origin: [...origins],
	});
