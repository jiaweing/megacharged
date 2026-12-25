import type { UpdateStateRecord } from "@mocodb/game-data/update";
import { compareVersions } from "@mocodb/game-data/versions";

import { fetchFollowing } from "./download";
import { attemptFor, recordAttempt } from "./fetch-policy";
import type { FetchOutcome, FetchSource } from "./sources";
import type { Fetcher } from "./store-version";

/**
 * The mirror can lag behind the store. Then the job must not spend its one
 * download of the new store version on the old file: before downloading it
 * asks the mirror (one HEAD request) which version it offers, and a
 * downloaded bundle that holds an older version than the store's is not the
 * final attempt either. Both are soft ("mirror not updated yet"): retried
 * next run and not counted towards the failed runs.
 */

const PEEK_TIMEOUT_MS = 30_000;
/** A dotted version of three or more numbers inside a file name. */
const VERSION_IN_NAME = /(?:^|[^0-9.])(\d+(?:\.\d+){2,})(?![0-9.])/;
const DISPOSITION_NAME = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i;
/** The gate's message for a bundle of another version (extract-step.ts). */
const OTHER_VERSION = /the game file holds (\d+(?:\.\d+)*), the store has/;

const decoded = (text: string): string => {
	try {
		return decodeURIComponent(text);
	} catch {
		return text;
	}
};

const versionInName = (name: string | undefined): string | undefined =>
	name ? VERSION_IN_NAME.exec(decoded(name))?.[1] : undefined;

/**
 * The version a mirror answer names: the file name of its
 * Content-Disposition header, else the last path part of the final URL
 * after redirects. Undefined when the answer names none.
 */
export function offeredVersion(
	response: Response,
	finalUrl?: URL
): string | undefined {
	const disposition = response.headers.get("content-disposition") ?? "";
	return (
		versionInName(DISPOSITION_NAME.exec(disposition)?.[1]) ??
		versionInName(finalUrl?.pathname.split("/").at(-1))
	);
}

/**
 * One HEAD request to the mirror, redirects followed like the download's
 * (https only, at most five); undefined when it does not say or cannot be
 * asked.
 */
export async function peekMirrorVersion(
	fetcher: Fetcher,
	url: string,
	headers: Record<string, string>
): Promise<string | undefined> {
	try {
		const followed = await fetchFollowing(fetcher, url, {
			headers,
			method: "HEAD",
			signal: AbortSignal.timeout(PEEK_TIMEOUT_MS),
		});
		if (!followed.ok) {
			return;
		}
		await followed.response.body?.cancel();
		return followed.response.ok
			? offeredVersion(followed.response, followed.url)
			: undefined;
	} catch {
		/* A mirror that cannot be asked says nothing; the download decides. */
	}
}

export const mirrorBehind = (
	offered: string,
	storeVersion: string
): FetchOutcome => ({
	error: `mirror not updated yet: it offers ${offered}, the store has ${storeVersion}`,
	hard: false,
	mirrorBehind: true,
	ok: false,
});

/** A fetch source that first asks the mirror which version it offers. */
export class MirrorCheckedSource implements FetchSource {
	readonly name: string;
	private readonly inner: FetchSource;
	private readonly peek: () => Promise<string | undefined>;

	constructor(inner: FetchSource, peek: () => Promise<string | undefined>) {
		this.inner = inner;
		this.name = inner.name;
		this.peek = peek;
	}

	async fetch(
		version: string,
		inbox: string,
		maxBytes: number
	): Promise<FetchOutcome> {
		const offered = await this.peek();
		if (offered && compareVersions(offered, version) < 0) {
			return mirrorBehind(offered, version);
		}
		return await this.inner.fetch(version, inbox, maxBytes);
	}
}

/**
 * After the gate rejected a downloaded game file: when it held an older
 * version than the store's, the download of the store version is not used
 * up. Returns the state with a soft attempt, or undefined when the
 * rejection was something else.
 */
export function afterOlderDownload(
	state: UpdateStateRecord,
	storeVersion: string,
	reason: string,
	now: Date
): UpdateStateRecord | undefined {
	const held = OTHER_VERSION.exec(reason)?.[1];
	if (
		!held ||
		compareVersions(held, storeVersion) >= 0 ||
		attemptFor(state, storeVersion)?.result !== "downloaded"
	) {
		return;
	}
	return recordAttempt(
		state,
		storeVersion,
		mirrorBehind(held, storeVersion),
		now
	);
}
