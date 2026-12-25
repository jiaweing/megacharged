import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { type Server, serve } from "bun";

import { fetchDecision, recordAttempt } from "../src/update/fetch-policy";
import {
	afterOlderDownload,
	MirrorCheckedSource,
	offeredVersion,
	peekMirrorVersion,
} from "../src/update/mirror";
import type { FetchSource } from "../src/update/sources";
import { emptyState } from "../src/update/state";
import type { Fetcher } from "../src/update/store-version";

/* A mirror that still offers an older version, against a local server only. */

const NOW = new Date("2026-12-05T06:00:00Z");
let server: Server<undefined> | undefined;
let base = "";
const methods: string[] = [];

/** The job asks https addresses only; the local server speaks http. */
const localFetch: Fetcher = (address, init) =>
	fetch(address.replace("https://", "http://"), init);

beforeAll(() => {
	server = serve({
		fetch: (request) => {
			methods.push(request.method);
			const path = new URL(request.url).pathname;
			if (path === "/named") {
				return new Response(null, {
					headers: {
						"Content-Disposition":
							'attachment; filename="Mo.co_14.4.0_APKPure.xapk"',
					},
				});
			}
			if (path === "/redirect") {
				return Response.redirect(
					`${base}/files/Mo.co_14.5.0_APKPure.xapk`,
					302
				);
			}
			if (path === "/plain-http") {
				return Response.redirect("http://files.test/Mo.co_14.5.0.xapk", 302);
			}
			return new Response(null, { status: path === "/missing" ? 404 : 200 });
		},
		port: 0,
	});
	base = `https://127.0.0.1:${server.port}`;
});

afterAll(() => {
	server?.stop(true);
});

describe("the version the mirror offers", () => {
	test("is read from Content-Disposition with one HEAD request", async () => {
		methods.length = 0;
		expect(await peekMirrorVersion(localFetch, `${base}/named`, {})).toBe(
			"14.4.0"
		);
		expect(methods).toEqual(["HEAD"]);
	});

	test("is read from the final URL after a redirect", async () => {
		expect(await peekMirrorVersion(localFetch, `${base}/redirect`, {})).toBe(
			"14.5.0"
		);
	});

	test("is unknown when the answer names none or fails", async () => {
		expect(
			await peekMirrorVersion(localFetch, `${base}/plain`, {})
		).toBeUndefined();
		expect(
			await peekMirrorVersion(localFetch, `${base}/missing`, {})
		).toBeUndefined();
		expect(
			await peekMirrorVersion(localFetch, "https://127.0.0.1:1/x", {})
		).toBeUndefined();
	});

	test("is unknown when the redirect leaves https", async () => {
		methods.length = 0;
		expect(
			await peekMirrorVersion(localFetch, `${base}/plain-http`, {})
		).toBeUndefined();
		expect(methods).toEqual(["HEAD"]);
	});

	test("takes RFC 5987 file names", () => {
		const response = new Response(null, {
			headers: {
				"Content-Disposition":
					"attachment; filename*=UTF-8''mo.co%2014.6.1%20release.xapk",
			},
		});
		expect(offeredVersion(response)).toBe("14.6.1");
	});
});

describe("mirror not updated yet", () => {
	const MAX_BYTES = 1000;
	const inner = (calls: string[]): FetchSource => ({
		fetch: (version, _inbox, maxBytes) => {
			calls.push(`${version} up to ${maxBytes}`);
			return Promise.resolve({ file: "/inbox/x.xapk", ok: true });
		},
		name: "fake",
	});

	test("an older offer skips the download; a newer or unknown one downloads", async () => {
		const calls: string[] = [];
		const behind = new MirrorCheckedSource(inner(calls), () =>
			Promise.resolve("14.4.0")
		);
		expect(await behind.fetch("14.5.0", "/inbox", MAX_BYTES)).toMatchObject({
			error: "mirror not updated yet: it offers 14.4.0, the store has 14.5.0",
			hard: false,
			mirrorBehind: true,
		});
		expect(calls).toEqual([]);
		for (const offer of ["14.5.0", undefined]) {
			const source = new MirrorCheckedSource(inner(calls), () =>
				Promise.resolve(offer)
			);
			// biome-ignore lint/performance/noAwaitInLoops: one source after the other
			const outcome = await source.fetch("14.5.0", "/inbox", MAX_BYTES);
			expect(outcome.ok).toBe(true);
		}
		expect(calls).toEqual(["14.5.0 up to 1000", "14.5.0 up to 1000"]);
	});

	test("is retried next run and never counts towards giving up", () => {
		let state = emptyState();
		for (let run = 0; run < 5; run += 1) {
			state = recordAttempt(
				state,
				"14.5.0",
				{
					error: "mirror not updated yet",
					hard: false,
					mirrorBehind: true,
					ok: false,
				},
				NOW
			);
		}
		expect(state.fetches).toEqual([
			{
				error: "mirror not updated yet",
				failedRuns: 0,
				lastAttemptAt: NOW,
				result: "failed",
				version: "14.5.0",
			},
		]);
		expect(fetchDecision(state, "14.5.0")).toBe("download");
	});

	test("a downloaded bundle of an older version gives the download back", () => {
		const downloaded = recordAttempt(
			emptyState(),
			"14.5.0",
			{ file: "/inbox/x.xapk", ok: true },
			NOW
		);
		const older = afterOlderDownload(
			downloaded,
			"14.5.0",
			"the game file holds 14.4.0, the store has 14.5.0",
			NOW
		);
		expect(older && fetchDecision(older, "14.5.0")).toBe("download");
		expect(older?.fetches[0]?.failedRuns).toBe(0);
		for (const reason of [
			"the game file holds 14.6.0, the store has 14.5.0",
			"signature check failed: base.apk: no v2 or v3 signature",
		]) {
			expect(
				afterOlderDownload(downloaded, "14.5.0", reason, NOW)
			).toBeUndefined();
		}
	});
});
