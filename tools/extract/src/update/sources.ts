import { join } from "node:path";

import { chooseInboxFile, listInbox } from "./inbox";

/**
 * Where the game file comes from. A FileSource finds a file that is already
 * there (the inbox); a FetchSource puts one into the inbox (APKPure). New
 * sources plug in here without touching the rest of the job.
 */

export interface FileSource {
	/** Path of the game file to process, or undefined when there is none. */
	find: () => string | undefined;
	readonly name: string;
}

export type FetchOutcome =
	| { file: string; ok: true }
	| {
			error: string;
			hard: boolean;
			/** The mirror still offers an older version: soft, not counted. */
			mirrorBehind?: boolean;
			ok: false;
	  };

export interface FetchSource {
	/** Downloads the game file of `version` into `inbox`; a file over `maxBytes` is refused. */
	fetch: (
		version: string,
		inbox: string,
		maxBytes: number
	) => Promise<FetchOutcome>;
	readonly name: string;
}

/** The inbox folder: the newest settled game file in it. */
export class InboxSource implements FileSource {
	readonly name = "inbox";
	private readonly dir: string;
	private readonly now: () => number;

	constructor(dir: string, now: () => number = Date.now) {
		this.dir = dir;
		this.now = now;
	}

	find(): string | undefined {
		const { chosen } = chooseInboxFile(listInbox(this.dir), this.now());
		return chosen ? join(this.dir, chosen) : undefined;
	}
}
