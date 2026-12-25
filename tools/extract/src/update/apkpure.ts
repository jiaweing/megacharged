import { readdirSync, renameSync, rmSync, utimesSync } from "node:fs";
import { join } from "node:path";

import { ZipFile } from "../zip";
import { downloadTo } from "./download";
import { downloadWithRetries } from "./fetch-policy";
import { SETTLE_MS } from "./inbox";
import type { FetchOutcome, FetchSource } from "./sources";
import type { Fetcher } from "./store-version";

/**
 * The APKPure download of the mo.co XAPK. The site owner approved (5 Dec 2026)
 * that the job presents itself as a browser here: a browser User-Agent and
 * normal browser headers, nothing more. No cookies, no proxy, no paid
 * unblocker, and a CAPTCHA or bot check is never solved: it is a failure.
 */

export const APKPURE_XAPK_URL =
	"https://d.apkpure.com/b/XAPK/com.supercell.moco?version=latest";

/** The only headers the download sends. */
export const BROWSER_HEADERS: Readonly<Record<string, string>> = {
	Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
	"Accept-Encoding": "identity",
	"Accept-Language": "en-US,en;q=0.9",
	"User-Agent":
		"Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
};

/** The whole 3.9 GB download may take this long. */
const DOWNLOAD_TIMEOUT_MS = 2 * 60 * 60 * 1000;
const PART = ".xapk.part";

export interface ApkpureDeps {
	fetcher: Fetcher;
	sleep: (ms: number) => Promise<void>;
	url: string;
}

export const defaultApkpureDeps = (): ApkpureDeps => ({
	fetcher: fetch,
	sleep: (ms) => new Promise((done) => setTimeout(done, ms)),
	url: APKPURE_XAPK_URL,
});

/** True when the file is a whole zip (its central directory can be read). */
const isWholeZip = (path: string): boolean => {
	try {
		ZipFile.open(path).close();
		return true;
	} catch {
		return false;
	}
};

export class ApkpureSource implements FetchSource {
	readonly name = "apkpure";
	private readonly deps: ApkpureDeps;

	constructor(deps: ApkpureDeps = defaultApkpureDeps()) {
		this.deps = deps;
	}

	async fetch(
		version: string,
		inbox: string,
		maxBytes: number
	): Promise<FetchOutcome> {
		const name = `mo.co-${version}.xapk`;
		const partPath = join(inbox, `${name}.part`);
		/* A part file of another store version is never resumed. */
		for (const file of readdirSync(inbox)) {
			if (file.endsWith(PART) && file !== `${name}.part`) {
				rmSync(join(inbox, file), { force: true });
			}
		}
		const result = await downloadWithRetries(
			() =>
				downloadTo({
					fetcher: this.deps.fetcher,
					headers: { ...BROWSER_HEADERS },
					maxBytes,
					partPath,
					timeoutMs: DOWNLOAD_TIMEOUT_MS,
					url: this.deps.url,
				}),
			this.deps.sleep
		);
		if (!result.ok) {
			return result;
		}
		if (!isWholeZip(partPath)) {
			rmSync(partPath, { force: true });
			return {
				error: "the downloaded file is not a whole zip",
				hard: false,
				ok: false,
			};
		}
		const file = join(inbox, name);
		renameSync(partPath, file);
		/* Complete: dated past the settle time, so the inbox takes it at once. */
		const settled = new Date(Date.now() - SETTLE_MS);
		utimesSync(file, settled, settled);
		return { file, ok: true };
	}
}
