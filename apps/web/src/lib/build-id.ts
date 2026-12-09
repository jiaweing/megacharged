import { readFileSync } from "node:fs";
import { join } from "node:path";

import { DEV_BUILD } from "./version-watch";

let cached: string | null = null;

/**
 * The id of the running Next build, from .next/BUILD_ID. next build writes
 * that file before it prerenders pages, so a page made at build time and the
 * running server read the same id. next dev has no such file and reports
 * "development", which the watch never reloads for.
 */
export function buildId(): string {
	if (cached === null) {
		try {
			cached =
				readFileSync(join(process.cwd(), ".next", "BUILD_ID"), "utf8").trim() ||
				DEV_BUILD;
		} catch {
			cached = DEV_BUILD;
		}
	}
	return cached;
}
