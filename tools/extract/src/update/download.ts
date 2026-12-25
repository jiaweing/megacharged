import {
	closeSync,
	existsSync,
	openSync,
	readSync,
	rmSync,
	statSync,
	writeSync,
} from "node:fs";

import type { Fetcher } from "./store-version";

/**
 * One HTTP download into a `.part` file, resumed with a Range request when
 * the server allows it. Redirects are followed by hand: at most
 * MAX_REDIRECTS, and every address must be https. Anything that is not the
 * zip we asked for (an HTML page, a bot check, other bytes, a file over the
 * size limit) is a hard failure: it is never worked around. Network errors,
 * server errors and cut downloads are soft: a later try may resume.
 */

export type DownloadResult =
	| { bytes: number; ok: true; resumed: boolean }
	| { error: string; hard: boolean; ok: false };

export interface DownloadRequest {
	fetcher: Fetcher;
	headers: Record<string, string>;
	/** Largest file accepted, by the server's stated length and by the bytes written. */
	maxBytes: number;
	partPath: string;
	timeoutMs: number;
	url: string;
}

export const MAX_REDIRECTS = 5;
const REDIRECT_STATUS = new Set([301, 302, 303, 307, 308]);
const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04];
const HTML = /^(text\/html|application\/xhtml)/i;
const SOFT_STATUS = new Set([408, 425, 429]);
const PARTIAL_CONTENT = 206;
const RANGE_NOT_SATISFIABLE = 416;

type Failed = Extract<DownloadResult, { ok: false }>;

const soft = (error: string): Failed => ({ error, hard: false, ok: false });
const hard = (error: string): Failed => ({ error, hard: true, ok: false });

/** The answer at the end of the redirects, or why they were not followed. */
export type Followed =
	| { ok: true; response: Response; url: URL }
	| { error: string; ok: false };

const parseUrl = (value: string, base?: URL): URL | undefined => {
	try {
		return new URL(value, base);
	} catch {
		/* Not an address; the caller reports it. */
	}
};

/**
 * One request that follows redirects by hand, with the same method and
 * headers on every hop. An address that is not https, a redirect without a
 * target and more than MAX_REDIRECTS redirects are refused; a thrown network
 * error is the caller's to handle.
 */
export async function fetchFollowing(
	fetcher: Fetcher,
	url: string,
	init: RequestInit
): Promise<Followed> {
	let current = parseUrl(url);
	for (let hop = 0; current; hop += 1) {
		if (current.protocol !== "https:") {
			return {
				error: `the address ${current.protocol}//${current.host} is not https`,
				ok: false,
			};
		}
		// biome-ignore lint/performance/noAwaitInLoops: each hop is known only from the answer before it
		const response = await fetcher(current.href, {
			...init,
			redirect: "manual",
		});
		if (!REDIRECT_STATUS.has(response.status)) {
			return { ok: true, response, url: current };
		}
		await response.body?.cancel();
		if (hop === MAX_REDIRECTS) {
			return { error: `more than ${MAX_REDIRECTS} redirects`, ok: false };
		}
		const location = response.headers.get("location");
		if (!location) {
			return {
				error: `a redirect (${response.status}) without a target`,
				ok: false,
			};
		}
		current = parseUrl(location, current);
	}
	return { error: "an address that cannot be read", ok: false };
}

const sizeOf = (path: string): number =>
	existsSync(path) ? statSync(path).size : 0;

const startsWithZipMagic = (path: string): boolean => {
	const fd = openSync(path, "r");
	try {
		const head = Buffer.alloc(ZIP_MAGIC.length);
		readSync(fd, head, 0, head.length, 0);
		return ZIP_MAGIC.every((byte, i) => head[i] === byte);
	} finally {
		closeSync(fd);
	}
};

/** True when a 206 answer continues exactly where the part file ends. */
const continuesAt = (response: Response, existing: number): boolean =>
	response.status === PARTIAL_CONTENT &&
	existing > 0 &&
	(response.headers.get("content-range") ?? "").startsWith(
		`bytes ${existing}-`
	);

/** Classifies an answer that cannot be written as the game file. */
function refusal(response: Response, existing: number): Failed | undefined {
	const { status } = response;
	if (status === RANGE_NOT_SATISFIABLE && existing > 0) {
		return soft("the server cannot resume this download; it restarts next try");
	}
	if (status >= 500 || SOFT_STATUS.has(status)) {
		return soft(`the server answered ${status}`);
	}
	if (status !== 200 && status !== PARTIAL_CONTENT) {
		return hard(`the server refused the download (${status})`);
	}
	if (HTML.test(response.headers.get("content-type") ?? "")) {
		return hard(
			"the server sent an HTML page instead of the game file (bot check)"
		);
	}
	if (status === PARTIAL_CONTENT && !continuesAt(response, existing)) {
		return soft(
			"the server sent a part that does not continue the file; it restarts next try"
		);
	}
}

interface Body {
	checked: boolean;
	error?: string;
	/** True when the body grew past the size limit and was cut. */
	tooLarge?: boolean;
	written: number;
}

async function writeBody(
	response: Response,
	partPath: string,
	resumed: boolean,
	room: number
): Promise<Body> {
	const fd = openSync(partPath, resumed ? "a" : "w");
	let written = 0;
	let head = Buffer.alloc(0);
	let checked = resumed;
	try {
		for await (const chunk of response.body ?? []) {
			const bytes = Buffer.from(chunk);
			if (!checked) {
				head = Buffer.concat([head, bytes]).subarray(0, ZIP_MAGIC.length);
				if (head.length >= ZIP_MAGIC.length) {
					if (!ZIP_MAGIC.every((byte, i) => head[i] === byte)) {
						return { checked: false, written };
					}
					checked = true;
				}
			}
			if (written + bytes.length > room) {
				return { checked, tooLarge: true, written };
			}
			writeSync(fd, bytes);
			written += bytes.length;
		}
	} catch (error) {
		return { checked, error: (error as Error).message, written };
	} finally {
		closeSync(fd);
	}
	return { checked, written };
}

/** The result of a body that was written, whole or not. */
function bodyResult(
	body: Body,
	partPath: string,
	sizes: { length: number; maxBytes: number; start: number }
): DownloadResult {
	const { length, maxBytes, start } = sizes;
	if (body.tooLarge) {
		rmSync(partPath, { force: true });
		return hard(
			`the download is larger than the limit of ${maxBytes} bytes; nothing kept`
		);
	}
	if (!body.checked) {
		rmSync(partPath, { force: true });
		return body.error
			? soft(`the download broke at once: ${body.error}`)
			: hard("the server sent something that is not a zip file");
	}
	if (body.error) {
		return soft(
			`the download broke after ${start + body.written} bytes: ${body.error}`
		);
	}
	if (Number.isFinite(length) && length > 0 && body.written < length) {
		return soft(
			`the download stopped at ${start + body.written} of ${start + length} bytes`
		);
	}
	return { bytes: start + body.written, ok: true, resumed: start > 0 };
}

export async function downloadTo(
	request: DownloadRequest
): Promise<DownloadResult> {
	const { maxBytes, partPath } = request;
	let existing = sizeOf(partPath);
	if (existing > 0 && !startsWithZipMagic(partPath)) {
		rmSync(partPath);
		existing = 0;
	}
	let followed: Followed;
	try {
		followed = await fetchFollowing(request.fetcher, request.url, {
			headers: {
				...request.headers,
				...(existing > 0 ? { Range: `bytes=${existing}-` } : {}),
			},
			signal: AbortSignal.timeout(request.timeoutMs),
		});
	} catch (error) {
		return soft(`the download could not start: ${(error as Error).message}`);
	}
	if (!followed.ok) {
		return hard(`the download was not followed: ${followed.error}`);
	}
	const { response } = followed;
	const refused = refusal(response, existing);
	if (refused) {
		await response.body?.cancel();
		if (
			response.status === RANGE_NOT_SATISFIABLE ||
			response.status === PARTIAL_CONTENT
		) {
			rmSync(partPath, { force: true });
		}
		return refused;
	}
	const start = continuesAt(response, existing) ? existing : 0;
	const length = Number(response.headers.get("content-length"));
	if (Number.isFinite(length) && start + length > maxBytes) {
		await response.body?.cancel();
		rmSync(partPath, { force: true });
		return hard(
			`the server offers ${start + length} bytes, over the limit of ${maxBytes}; nothing downloaded`
		);
	}
	const body = await writeBody(response, partPath, start > 0, maxBytes - start);
	return bodyResult(body, partPath, { length, maxBytes, start });
}
