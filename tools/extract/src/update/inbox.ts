import {
	mkdirSync,
	readdirSync,
	renameSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { basename, extname, join } from "node:path";

import { BUNDLE_EXTENSIONS } from "../apk-source";

/**
 * The inbox folder: a person (or the fetch step) puts one game file there.
 * Its version is read from inside the file later, never from its name.
 */

export const REJECTED_DIR = "rejected";
/** A file younger than this may still be being copied in. */
export const SETTLE_MS = 2 * 60 * 1000;
const GAME_FILE_EXTENSIONS = new Set([...BUNDLE_EXTENSIONS, ".apk"]);
const INCOMPLETE = /\.(part|partial|tmp|crdownload)$/i;

export interface InboxEntry {
	isFile: boolean;
	mtimeMs: number;
	name: string;
}

export interface InboxChoice {
	chosen?: string;
	skipped: { name: string; reason: string }[];
}

const skipReason = (entry: InboxEntry, now: number): string | undefined => {
	if (!entry.isFile) {
		return "not a file";
	}
	if (entry.name.startsWith(".") || INCOMPLETE.test(entry.name)) {
		return "incomplete download or copy";
	}
	if (!GAME_FILE_EXTENSIONS.has(extname(entry.name).toLowerCase())) {
		return "not an .apk, .apkm, .xapk or .apks file";
	}
	if (now - entry.mtimeMs < SETTLE_MS) {
		return "still being written";
	}
};

/** The newest settled game file of the inbox, and why the others were skipped. */
export function chooseInboxFile(
	entries: InboxEntry[],
	now: number
): InboxChoice {
	const skipped: InboxChoice["skipped"] = [];
	const candidates: InboxEntry[] = [];
	for (const entry of entries) {
		const reason = skipReason(entry, now);
		if (reason) {
			skipped.push({ name: entry.name, reason });
		} else {
			candidates.push(entry);
		}
	}
	candidates.sort(
		(a, b) => b.mtimeMs - a.mtimeMs || a.name.localeCompare(b.name)
	);
	return { chosen: candidates[0]?.name, skipped };
}

export function listInbox(dir: string): InboxEntry[] {
	mkdirSync(dir, { recursive: true });
	return readdirSync(dir).map((name) => {
		const stats = statSync(join(dir, name));
		return { isFile: stats.isFile(), mtimeMs: stats.mtimeMs, name };
	});
}

/** Moves a refused game file to inbox/rejected with a note of the reason. */
export function rejectFile(
	inbox: string,
	file: string,
	reason: string
): string {
	const dir = join(inbox, REJECTED_DIR);
	mkdirSync(dir, { recursive: true });
	const target = join(dir, basename(file));
	renameSync(file, target);
	writeFileSync(`${target}.reason.txt`, `${reason}\n`);
	return target;
}
