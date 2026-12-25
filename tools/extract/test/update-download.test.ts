import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import {
	downloadTo,
	fetchFollowing,
	MAX_REDIRECTS,
} from "../src/update/download";
import type { Fetcher } from "../src/update/store-version";
import { buildZip, tempDir } from "./helpers";

/*
 * The limits of one download: https on every redirect, a few redirects at
 * most, and a file no larger than allowed. The answers are made here, no
 * request leaves the process.
 */

const ZIP = Buffer.from(
	buildZip([{ data: new Uint8Array(4000).fill(7), name: "base.apk" }])
);
const HALF = Math.floor(ZIP.length / 2);
const START = "https://mirror.test/game";

const redirect = (location?: string): Response =>
	new Response(null, {
		headers: location === undefined ? {} : { Location: location },
		status: 302,
	});

/** Gives the answers one after the other and keeps the addresses asked for. */
function answers(...responses: Response[]) {
	const asked: string[] = [];
	const fetcher: Fetcher = (url, init) => {
		expect(init?.redirect).toBe("manual");
		const response = responses[asked.length];
		asked.push(url);
		return response
			? Promise.resolve(response)
			: Promise.reject(new Error("one request too many"));
	};
	return { asked, fetcher };
}

/** The ZIP in small pieces, without a stated length. */
const streamed = (): Response =>
	new Response(
		new ReadableStream({
			start(controller) {
				for (let at = 0; at < ZIP.length; at += 100) {
					controller.enqueue(new Uint8Array(ZIP.subarray(at, at + 100)));
				}
				controller.close();
			},
		})
	);

/** One download into a new folder, over a part file when `part` is given. */
async function download(fetcher: Fetcher, maxBytes: number, part?: Buffer) {
	const partPath = join(tempDir(), "game.xapk.part");
	if (part) {
		writeFileSync(partPath, part);
	}
	const result = await downloadTo({
		fetcher,
		headers: {},
		maxBytes,
		partPath,
		timeoutMs: 10_000,
		url: START,
	});
	return { partPath, result };
}

describe("redirects", () => {
	test("are followed to https addresses, relative ones too", async () => {
		const { asked, fetcher } = answers(
			redirect("https://files.test/a"),
			redirect("/b/game.xapk"),
			new Response(ZIP)
		);
		const { partPath, result } = await download(fetcher, ZIP.length);
		expect(result).toEqual({ bytes: ZIP.length, ok: true, resumed: false });
		expect(readFileSync(partPath)).toEqual(ZIP);
		expect(asked).toEqual([
			START,
			"https://files.test/a",
			"https://files.test/b/game.xapk",
		]);
	});

	const refused: [string | undefined, string][] = [
		["http://files.test/game.xapk", "http://files.test is not https"],
		["file:///etc/passwd", "is not https"],
		["https://[bad", "cannot be read"],
		[undefined, "without a target"],
	];
	test.each(refused)("to %p is refused", async (location, message) => {
		const { asked, fetcher } = answers(redirect(location));
		const { partPath, result } = await download(fetcher, ZIP.length);
		expect(result).toMatchObject({ hard: true, ok: false });
		expect(result.ok ? "" : result.error).toContain(message);
		expect(asked).toEqual([START]);
		expect(existsSync(partPath)).toBe(false);
	});

	test("end after a few", async () => {
		const loop = Array.from({ length: MAX_REDIRECTS + 2 }, () =>
			redirect(START)
		);
		const { asked, fetcher } = answers(...loop);
		expect(await fetchFollowing(fetcher, START, {})).toEqual({
			error: `more than ${MAX_REDIRECTS} redirects`,
			ok: false,
		});
		expect(asked).toHaveLength(MAX_REDIRECTS + 1);
	});

	test("a first address that is not https is never asked", async () => {
		const { asked, fetcher } = answers();
		const followed = await fetchFollowing(fetcher, "http://mirror.test/", {});
		expect(followed.ok).toBe(false);
		expect(asked).toEqual([]);
	});
});

describe("the size limit", () => {
	test("refuses a file whose stated length is over it", async () => {
		const { fetcher } = answers(
			new Response(ZIP, { headers: { "Content-Length": String(ZIP.length) } })
		);
		const { partPath, result } = await download(fetcher, ZIP.length - 1);
		expect(result).toMatchObject({ hard: true, ok: false });
		expect(result.ok ? "" : result.error).toContain("nothing downloaded");
		expect(existsSync(partPath)).toBe(false);
	});

	test("cuts a file that grows past it without saying so", async () => {
		const cut = await download(answers(streamed()).fetcher, ZIP.length - 1);
		expect(cut.result).toMatchObject({ hard: true, ok: false });
		expect(cut.result.ok ? "" : cut.result.error).toContain("larger than");
		expect(existsSync(cut.partPath)).toBe(false);
		const whole = await download(answers(streamed()).fetcher, ZIP.length);
		expect(whole.result).toMatchObject({ bytes: ZIP.length, ok: true });
	});

	test("counts the part that is already there", async () => {
		const rest = () =>
			new Response(ZIP.subarray(HALF), {
				headers: {
					"Content-Range": `bytes ${HALF}-${ZIP.length - 1}/${ZIP.length}`,
				},
				status: 206,
			});
		const part = ZIP.subarray(0, HALF);
		const over = await download(answers(rest()).fetcher, ZIP.length - 1, part);
		expect(over.result).toMatchObject({ hard: true, ok: false });
		expect(existsSync(over.partPath)).toBe(false);
		const fits = await download(answers(rest()).fetcher, ZIP.length, part);
		expect(fits.result).toEqual({ bytes: ZIP.length, ok: true, resumed: true });
		expect(readFileSync(fits.partPath)).toEqual(ZIP);
	});
});

describe("a part answer that does not continue the file", () => {
	test("is not written; the next try starts over", async () => {
		const { fetcher } = answers(
			new Response(ZIP.subarray(10), {
				headers: {
					"Content-Range": `bytes 10-${ZIP.length - 1}/${ZIP.length}`,
				},
				status: 206,
			})
		);
		const { partPath, result } = await download(
			fetcher,
			ZIP.length,
			ZIP.subarray(0, HALF)
		);
		expect(result).toMatchObject({ hard: false, ok: false });
		expect(existsSync(partPath)).toBe(false);
	});
});
