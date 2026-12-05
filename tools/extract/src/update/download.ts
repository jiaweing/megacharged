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
 * the server allows it. Anything that is not the zip we asked for (an HTML
 * page, a bot check, other bytes) is a hard failure: it is never worked
 * around. Network errors, server errors and cut downloads are soft: a later
 * try may resume.
 */

export type DownloadResult =
	| { bytes: number; ok: true; resumed: boolean }
	| { error: string; hard: boolean; ok: false };

export interface DownloadRequest {
	fetcher: Fetcher;
	headers: Record<string, string>;
	partPath: string;
	timeoutMs: number;
	url: string;
}

const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04];
const HTML = /^(text\/html|application\/xhtml)/i;
const SOFT_STATUS = new Set([408, 425, 429]);
const RANGE_NOT_SATISFIABLE = 416;

const soft = (error: string): DownloadResult => ({
	error,
	hard: false,
	ok: false,
});
const hard = (error: string): DownloadResult => ({
	error,
	hard: true,
	ok: false,
});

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

/** Classifies an answer that cannot be written as the game file. */
function refusal(
	response: Response,
	existing: number
): DownloadResult | undefined {
	const { status } = response;
	if (status === RANGE_NOT_SATISFIABLE && existing > 0) {
		return soft("the server cannot resume this download; it restarts next try");
	}
	if (status >= 500 || SOFT_STATUS.has(status)) {
		return soft(`the server answered ${status}`);
	}
	if (status !== 200 && status !== 206) {
		return hard(`the server refused the download (${status})`);
	}
	if (HTML.test(response.headers.get("content-type") ?? "")) {
		return hard(
			"the server sent an HTML page instead of the game file (bot check)"
		);
	}
}

/** True when a 206 answer continues exactly where the part file ends. */
const continuesAt = (response: Response, existing: number): boolean =>
	response.status === 206 &&
	existing > 0 &&
	(response.headers.get("content-range") ?? "").startsWith(
		`bytes ${existing}-`
	);

async function writeBody(
	response: Response,
	partPath: string,
	resumed: boolean
): Promise<{ checked: boolean; written: number; error?: string }> {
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

export async function downloadTo(
	request: DownloadRequest
): Promise<DownloadResult> {
	const { partPath } = request;
	let existing = sizeOf(partPath);
	if (existing > 0 && !startsWithZipMagic(partPath)) {
		rmSync(partPath);
		existing = 0;
	}
	let response: Response;
	try {
		response = await request.fetcher(request.url, {
			headers: {
				...request.headers,
				...(existing > 0 ? { Range: `bytes=${existing}-` } : {}),
			},
			redirect: "follow",
			signal: AbortSignal.timeout(request.timeoutMs),
		});
	} catch (error) {
		return soft(`the download could not start: ${(error as Error).message}`);
	}
	const refused = refusal(response, existing);
	if (refused) {
		await response.body?.cancel();
		if (response.status === RANGE_NOT_SATISFIABLE) {
			rmSync(partPath, { force: true });
		}
		return refused;
	}
	const resumed = continuesAt(response, existing);
	const start = resumed ? existing : 0;
	const length = Number(response.headers.get("content-length"));
	const body = await writeBody(response, partPath, resumed);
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
	return { bytes: start + body.written, ok: true, resumed };
}
