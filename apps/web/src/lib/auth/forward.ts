import { clientIpOf } from "./client-ip";

/**
 * Passes the browser's /api/auth/* calls on to the auth API, so sign-in runs
 * on the web origin and the session cookie is first-party there. The cookie
 * the API sets goes back unchanged: it names no Domain, so the browser keeps
 * it for the web host alone.
 */

const AUTH_PATH_PREFIX = "/api/auth/";

/** Path tricks no auth route needs: empty or dot segments and encoded separators. */
const UNSAFE_PATH = /\/\/|\\|\/\.{1,2}(\/|$)|%2e|%2f|%5c/i;

/**
 * Request headers the auth API reads from a browser call. Everything else
 * stays behind, above all Host and the forwarding headers a client could set
 * itself. A plugin that reads one more header, such as a captcha token, has
 * to add it here.
 */
export const BROWSER_HEADERS = [
	"accept",
	"accept-language",
	"content-type",
	"cookie",
	"origin",
	"referer",
	"sec-fetch-dest",
	"sec-fetch-mode",
	"sec-fetch-site",
	"user-agent",
] as const;

/** What a server component sends when it asks the auth API who the visitor is. */
export const SESSION_HEADERS = ["cookie", "user-agent"] as const;

/** Response headers that describe one hop or its encoding, not the answer. */
const HOP_RESPONSE_HEADERS = new Set([
	"connection",
	"content-encoding",
	"content-length",
	"keep-alive",
	"proxy-authenticate",
	"proxy-authorization",
	"te",
	"trailer",
	"transfer-encoding",
	"upgrade",
]);

/**
 * Set on every call passed on, and refused on the way in: a deployment whose
 * API address points back at the web app answers once, it does not call itself
 * until the timeout.
 */
export const FORWARD_MARK = "x-mocodb-auth-forwarded";

/** Sign-in bodies are a few fields of JSON. */
const MAX_BODY_BYTES = 64 * 1024;
const DEFAULT_TIMEOUT_MS = 10_000;

const BAD_GATEWAY = 502;
const LOOP_DETECTED = 508;
const METHOD_NOT_ALLOWED = 405;
const NOT_FOUND = 404;
const PAYLOAD_TOO_LARGE = 413;
const NULL_BODY_STATUSES = new Set([204, 205, 304]);

export interface ForwardOptions {
	/** Name of the header that carries the visitor's address, when the proxy in front sets one. */
	clientIpHeader?: string;
	/** Replaces fetch in tests. */
	fetch?: typeof fetch;
	/**
	 * Told when the API gave no answer, for the server log: the path and the
	 * name of the error, never a header or a body.
	 */
	onUnreachable?: (failure: { cause: string; path: string }) => void;
	timeoutMs?: number;
	/** Origin of the auth API, such as http://api:3000. */
	upstream: string;
}

/**
 * Where a call goes on the auth API: same path and query on the upstream
 * origin, and only below /api/auth/. Nothing in the request can choose
 * another host or another part of the API.
 */
export const upstreamUrl = (
	requestUrl: string,
	upstream: string
): URL | null => {
	const { pathname, search } = new URL(requestUrl);
	if (!pathname.startsWith(AUTH_PATH_PREFIX) || UNSAFE_PATH.test(pathname)) {
		return null;
	}
	const { origin } = new URL(upstream);
	const target = new URL(`${origin}${pathname}${search}`);
	const stayed =
		target.origin === origin && target.pathname.startsWith(AUTH_PATH_PREFIX);
	return stayed ? target : null;
};

/**
 * The headers for a call to the auth API: the named ones from the incoming
 * request, plus the visitor's address when the proxy in front supplied a valid
 * one. X-Forwarded-For, X-Real-IP and their kind are never passed on.
 */
export const upstreamHeaders = (
	incoming: Headers,
	names: readonly string[],
	clientIpHeader?: string
): Headers => {
	const headers = new Headers();
	for (const name of names) {
		const value = incoming.get(name);
		if (value !== null) {
			headers.set(name, value);
		}
	}
	const clientIp = clientIpOf(incoming, clientIpHeader);
	if (clientIpHeader && clientIp) {
		headers.set(clientIpHeader, clientIp);
	}
	return headers;
};

/**
 * The API's answer for the browser. Set-Cookie goes through unchanged, one
 * header per cookie. Left out: hop headers, and the CORS grants the API adds
 * for other origins, which mean nothing on a same-origin answer. An answer
 * that says nothing about caching is marked no-store, because it now sits
 * behind the same CDN as the pages.
 */
export const downstreamHeaders = (upstream: Headers): Headers => {
	const headers = new Headers();
	for (const [name, value] of upstream) {
		const skipped =
			name === "set-cookie" ||
			HOP_RESPONSE_HEADERS.has(name) ||
			name.startsWith("access-control-");
		if (!skipped) {
			headers.set(name, value);
		}
	}
	for (const cookie of upstream.getSetCookie()) {
		headers.append("set-cookie", cookie);
	}
	if (!headers.has("cache-control")) {
		headers.set("cache-control", "no-store");
	}
	return headers;
};

const problem = (
	status: number,
	code: string,
	message: string,
	headers?: Record<string, string>
): Response =>
	Response.json(
		{ code, message },
		{ headers: { "cache-control": "no-store", ...headers }, status }
	);

/** The request body, or null when it is larger than a sign-in body can be. */
const readBody = async (
	request: Request
): Promise<Uint8Array<ArrayBuffer> | null> => {
	if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
		return null;
	}
	const chunks: Uint8Array[] = [];
	let size = 0;
	const reader = request.body?.getReader();
	while (reader) {
		// biome-ignore lint/performance/noAwaitInLoops: a stream is read in order
		const { done, value } = await reader.read();
		if (done) {
			break;
		}
		size += value.byteLength;
		if (size > MAX_BODY_BYTES) {
			await reader.cancel();
			return null;
		}
		chunks.push(value);
	}
	const body = new Uint8Array(size);
	let offset = 0;
	for (const chunk of chunks) {
		body.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return body;
};

export const forwardAuth = async (
	request: Request,
	options: ForwardOptions
): Promise<Response> => {
	const { method } = request;
	if (method !== "GET" && method !== "POST") {
		return problem(
			METHOD_NOT_ALLOWED,
			"METHOD_NOT_ALLOWED",
			"Method not allowed",
			{ allow: "GET, POST" }
		);
	}
	if (request.headers.has(FORWARD_MARK)) {
		return problem(
			LOOP_DETECTED,
			"AUTH_FORWARD_LOOP",
			"The auth API address points at the web app itself"
		);
	}
	const target = upstreamUrl(request.url, options.upstream);
	if (!target) {
		return problem(NOT_FOUND, "NOT_FOUND", "Not found");
	}
	const body = method === "POST" ? await readBody(request) : undefined;
	if (body === null) {
		return problem(
			PAYLOAD_TOO_LARGE,
			"PAYLOAD_TOO_LARGE",
			"Request body too large"
		);
	}

	const headers = upstreamHeaders(
		request.headers,
		BROWSER_HEADERS,
		options.clientIpHeader
	);
	headers.set(FORWARD_MARK, "1");

	let answer: Response;
	try {
		answer = await (options.fetch ?? fetch)(target, {
			body,
			cache: "no-store",
			headers,
			method,
			// A redirect is the browser's to follow, cookies and all.
			redirect: "manual",
			signal: AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS),
		});
	} catch (cause) {
		options.onUnreachable?.({
			cause: cause instanceof Error ? cause.name : "unknown",
			path: target.pathname,
		});
		return problem(
			BAD_GATEWAY,
			"AUTH_UNREACHABLE",
			"The auth API gave no answer"
		);
	}
	return new Response(
		NULL_BODY_STATUSES.has(answer.status) ? null : answer.body,
		{
			headers: downstreamHeaders(answer.headers),
			status: answer.status,
			statusText: answer.statusText,
		}
	);
};
