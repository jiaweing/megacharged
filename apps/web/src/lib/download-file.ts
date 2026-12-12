/**
 * Downloads a file with real progress for the download button. A file the
 * page may read (same site, or another site that allows it) and that is not
 * too big is streamed: progress is the share of its bytes that have arrived,
 * and the file is saved when the last byte is in. Anything else goes to the
 * browser's own download and the button just says it started. The progress
 * is never made up: when the size is unknown, or the bytes on the wire are
 * compressed so they cannot be counted against it, it stays at 0 until the
 * file is in.
 */

import type { DownloadOutcome } from "@mocodb/ui/components/download-button";

/** Files larger than this are left to the browser's own download. */
export const STREAM_LIMIT_BYTES = 200 * 1024 * 1024;

/** What the download needs from the browser, so a test can stand in for it. */
export interface DownloadHost {
	fetch: (url: string, init: { signal: AbortSignal }) => Promise<Response>;
	/** The browser's own download of a link. */
	native: (url: string, name: string) => void;
	/** Saves a file the page has read. */
	save: (blob: Blob, name: string) => void;
}

/**
 * The size of the body as it will be read, or null when it cannot be known:
 * no Content-Length, or a Content-Encoding (the length is then of the
 * compressed bytes, while the stream gives the bytes after decoding).
 */
export function bodySize(headers: Headers): number | null {
	const encoding = headers.get("content-encoding");
	if (encoding && encoding.toLowerCase() !== "identity") {
		return null;
	}
	const raw = headers.get("content-length");
	if (raw === null || raw.trim() === "") {
		return null;
	}
	const size = Number(raw);
	return Number.isSafeInteger(size) && size > 0 ? size : null;
}

/**
 * Fetches `url` and saves it as `name`, calling `report` with the share
 * that has arrived. A file the page may not read, or one over the limit, is
 * handed to the browser's own download instead. A missing file (an error
 * status) throws, so the button goes back to how it was.
 */
export async function downloadFile(
	url: string,
	name: string,
	report: (progress: number) => void,
	host: DownloadHost,
	limit = STREAM_LIMIT_BYTES
): Promise<DownloadOutcome> {
	const controller = new AbortController();
	let response: Response;
	try {
		response = await host.fetch(url, { signal: controller.signal });
	} catch {
		// Another site that does not let the page read it, or no network.
		host.native(url, name);
		return "started";
	}
	if (!response.ok) {
		controller.abort();
		throw new Error(`Download of ${url} failed: ${response.status}`);
	}
	const size = bodySize(response.headers);
	if (!response.body || (size !== null && size > limit)) {
		controller.abort();
		host.native(url, name);
		return "started";
	}

	const reader = response.body.getReader();
	const chunks: Uint8Array[] = [];
	let received = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) {
			break;
		}
		chunks.push(value);
		received += value.byteLength;
		if (size !== null) {
			report(Math.min(received / size, 1));
		}
	}
	const type = response.headers.get("content-type") ?? "";
	host.save(new Blob(chunks as BlobPart[], { type }), name);
	return "saved";
}

/** How long a saved file's object URL is kept before it is let go. */
const REVOKE_MS = 30_000;

const clickLink = (href: string, name: string) => {
	const link = document.createElement("a");
	link.href = href;
	link.download = name;
	link.rel = "noopener";
	link.style.display = "none";
	document.body.append(link);
	link.click();
	link.remove();
};

/** The real browser. */
export const browserHost: DownloadHost = {
	fetch: (url, init) => fetch(url, init),
	native: clickLink,
	save: (blob, name) => {
		const href = URL.createObjectURL(blob);
		clickLink(href, name);
		setTimeout(() => URL.revokeObjectURL(href), REVOKE_MS);
	},
};
