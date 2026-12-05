import type { UpdateResult } from "@mocodb/game-data/update";

/**
 * Exit codes of tools/extract/update.ts (documented in the README). The last
 * line of output is always one JSON summary with the same result.
 */
export const EXIT = {
	/** A brake tripped; nothing was published. */
	brakeTripped: 12,
	/** The store page could not be fetched or read. */
	checkFailed: 11,
	/** Every other failure. */
	failed: 1,
	/** No new version, imported, identical, downloaded or extracted. */
	ok: 0,
	/** The input was refused (forced command, hash, unsafe tarball); nothing imported. */
	refused: 13,
	/** A newer store version, but its game file has not arrived yet. */
	waiting: 10,
} as const;

const BY_RESULT: Record<UpdateResult, number> = {
	"brake-tripped": EXIT.brakeTripped,
	"check-failed": EXIT.checkFailed,
	downloaded: EXIT.ok,
	extracted: EXIT.ok,
	failed: EXIT.failed,
	identical: EXIT.ok,
	imported: EXIT.ok,
	refused: EXIT.refused,
	rejected: EXIT.failed,
	"up-to-date": EXIT.ok,
	waiting: EXIT.waiting,
	"would-import": EXIT.ok,
};

export const exitCodeFor = (result: UpdateResult): number => BY_RESULT[result];

/**
 * A run that stops with a known result: the message goes into the summary's
 * `error` and the result picks the exit code.
 */
export class UpdateFailure extends Error {
	readonly result: UpdateResult;

	constructor(result: UpdateResult, message: string, options?: ErrorOptions) {
		super(message, options);
		this.name = "UpdateFailure";
		this.result = result;
	}
}

/** The result for an error thrown anywhere in a run. */
export const resultOf = (error: unknown): UpdateResult =>
	error instanceof UpdateFailure ? error.result : "failed";
