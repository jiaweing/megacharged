import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { listen, type Server, serve, type TCPSocketListener } from "bun";

import { ApkpureSource, BROWSER_HEADERS } from "../src/update/apkpure";
import { downloadTo } from "../src/update/download";
import {
	BACKOFF_MS,
	fetchDecision,
	MAX_FAILED_RUNS,
	recordAttempt,
} from "../src/update/fetch-policy";
import { chooseInboxFile, listInbox } from "../src/update/inbox";
import { emptyState } from "../src/update/state";
import type { Fetcher } from "../src/update/store-version";
import { buildZip, tempDir } from "./helpers";

/*
 * The fetch step against a local HTTP server, never the real site: full
 * answers, resumed ranges, refusals, HTML pages and cut bodies.
 */

const ZIP = Buffer.from(
	buildZip([{ data: new Uint8Array(4000).fill(7), name: "base.apk" }])
);
const HALF = Math.floor(ZIP.length / 2);
const MAX_BYTES = 1_000_000;

/** The job asks https addresses only; the local servers speak http. */
const localFetch: Fetcher = (address, init) =>
	fetch(address.replace("https://", "http://"), init);

type Mode = "ok" | "403" | "html" | "not-zip" | "503";
let mode: Mode = "ok";
let requests: { range: string | null; userAgent: string | null }[] = [];

const answer = (request: Request): Response => {
	const range = request.headers.get("range");
	requests.push({ range, userAgent: request.headers.get("user-agent") });
	const zip = { "Content-Type": "application/vnd.android.package-archive" };
	switch (mode) {
		case "403":
			return new Response("Forbidden", { status: 403 });
		case "503":
			return new Response("busy", { status: 503 });
		case "html":
			return new Response("<html>Just a moment...</html>", {
				headers: { "Content-Type": "text/html; charset=utf-8" },
			});
		case "not-zip":
			return new Response("plain bytes, not a zip", { headers: zip });
		default:
			return new Response(ZIP, { headers: zip });
	}
};

let server: Server<undefined> | undefined;
let url = "";
const RANGE_HEADER = /^range: bytes=([0-9]+)-/im;

/**
 * Bun.serve always sends a body that matches its length, so the cut
 * download comes from a plain socket: the first answer stops halfway, a
 * range request gets the rest as 206.
 */
let cutServer: TCPSocketListener | undefined;
const received = new WeakMap<object, string>();
const CUT_CLOSE_DELAY_MS = 30;
let cutUrl = "";
const cutAnswer = (request: string): Buffer => {
	const start = RANGE_HEADER.exec(request)?.[1];
	requests.push({ range: start ? `bytes=${start}-` : null, userAgent: null });
	if (start === undefined) {
		return Buffer.concat([
			Buffer.from(`HTTP/1.1 200 OK
Content-Length: ${ZIP.length}
Connection: close

`),
			ZIP.subarray(0, HALF),
		]);
	}
	const from = Number(start);
	const rest = ZIP.subarray(from);
	return Buffer.concat([
		Buffer.from(
			`HTTP/1.1 206 Partial Content
Content-Length: ${rest.length}
Content-Range: bytes ${from}-${ZIP.length - 1}/${ZIP.length}
Connection: close

`
		),
		rest,
	]);
};
const sleeps: number[] = [];
const source = (from = url) =>
	new ApkpureSource({
		fetcher: localFetch,
		sleep: (ms) => {
			sleeps.push(ms);
			return Promise.resolve();
		},
		url: from,
	});
const reset = (next: Mode) => {
	mode = next;
	requests = [];
	sleeps.length = 0;
};

beforeAll(() => {
	server = serve({ fetch: answer, port: 0 });
	url = `https://127.0.0.1:${server.port}/b/XAPK/game`;
	const listener = listen({
		hostname: "127.0.0.1",
		port: 0,
		socket: {
			// A request can arrive in several chunks: answer once its headers
			// are all in, or a range request is read as a fresh one.
			data(socket, data) {
				const seen = (received.get(socket) ?? "") + data.toString();
				if (!seen.includes("\r\n\r\n")) {
					received.set(socket, seen);
					return;
				}
				received.delete(socket);
				// Close a moment after the bytes, so the client reads the half
				// body before it sees the cut, as on a real dropped line.
				socket.write(cutAnswer(seen));
				setTimeout(() => socket.end(), CUT_CLOSE_DELAY_MS);
			},
		},
	});
	cutServer = listener;
	cutUrl = `https://127.0.0.1:${listener.port}/b/XAPK/game`;
});

afterAll(() => {
	server?.stop(true);
	cutServer?.stop(true);
});

describe("APKPure download", () => {
	test("a whole zip lands in the inbox under its version, ready to take", async () => {
		reset("ok");
		const inbox = tempDir();
		const outcome = await source().fetch("14.5.0", inbox, MAX_BYTES);
		expect(outcome).toEqual({
			file: join(inbox, "mo.co-14.5.0.xapk"),
			ok: true,
		});
		expect(readFileSync(join(inbox, "mo.co-14.5.0.xapk"))).toEqual(ZIP);
		expect(requests).toHaveLength(1);
		expect(requests[0]?.range).toBeNull();
		expect(requests[0]?.userAgent).toBe(String(BROWSER_HEADERS["User-Agent"]));
		expect(chooseInboxFile(listInbox(inbox), Date.now()).chosen).toBe(
			"mo.co-14.5.0.xapk"
		);
	});

	test("a cut download is resumed with a range request", async () => {
		reset("ok");
		const inbox = tempDir();
		const outcome = await source(cutUrl).fetch("14.5.0", inbox, MAX_BYTES);
		expect(outcome.ok).toBe(true);
		expect(readFileSync(join(inbox, "mo.co-14.5.0.xapk"))).toEqual(ZIP);
		expect(requests.map((r) => r.range)).toEqual([null, `bytes=${HALF}-`]);
		expect(sleeps).toEqual([BACKOFF_MS[0]]);
	});

	test("a server that ignores the range restarts from the start", async () => {
		reset("ok");
		const inbox = tempDir();
		const part = join(inbox, "mo.co-14.5.0.xapk.part");
		writeFileSync(part, ZIP.subarray(0, HALF));
		const result = await downloadTo({
			fetcher: localFetch,
			headers: {},
			maxBytes: MAX_BYTES,
			partPath: part,
			timeoutMs: 10_000,
			url,
		});
		expect(result).toEqual({ bytes: ZIP.length, ok: true, resumed: false });
		expect(readFileSync(part)).toEqual(ZIP);
		expect(requests[0]?.range).toBe(`bytes=${HALF}-`);
	});

	test.each([
		["403", "refused the download (403)"],
		["html", "HTML page instead of the game file"],
		["not-zip", "not a zip file"],
	] as const)("%s is a hard failure, never retried", async (next, message) => {
		reset(next);
		const inbox = tempDir();
		const outcome = await source().fetch("14.5.0", inbox, MAX_BYTES);
		expect(outcome).toMatchObject({ hard: true, ok: false });
		expect(outcome.ok ? "" : outcome.error).toContain(message);
		expect(requests).toHaveLength(1);
		expect(readdirSync(inbox)).toEqual([]);
	});

	test("a server error is retried twice with backoff, then the run stops", async () => {
		reset("503");
		const outcome = await source().fetch("14.5.0", tempDir(), MAX_BYTES);
		expect(outcome).toMatchObject({ hard: false, ok: false });
		expect(requests).toHaveLength(3);
		expect(sleeps).toEqual([...BACKOFF_MS]);
	});

	test("a file over the size limit is a hard failure, nothing is kept", async () => {
		reset("ok");
		const inbox = tempDir();
		const outcome = await source().fetch("14.5.0", inbox, ZIP.length - 1);
		expect(outcome).toMatchObject({ hard: true, ok: false });
		expect(requests).toHaveLength(1);
		expect(readdirSync(inbox)).toEqual([]);
	});

	test("a part file of another version is not resumed", async () => {
		reset("ok");
		const inbox = tempDir();
		writeFileSync(join(inbox, "mo.co-14.4.0.xapk.part"), ZIP.subarray(0, 10));
		await source().fetch("14.5.0", inbox, MAX_BYTES);
		expect(existsSync(join(inbox, "mo.co-14.4.0.xapk.part"))).toBe(false);
	});
});

describe("fetch limits", () => {
	const now = new Date("2026-12-05T06:00:00Z");
	const soft = { error: "503", hard: false, ok: false } as const;

	test("one download per store version", () => {
		const done = recordAttempt(
			emptyState(),
			"14.5.0",
			{ file: "mo.co-14.5.0.xapk", ok: true },
			now
		);
		expect(fetchDecision(done, "14.5.0")).toBe("downloaded");
		expect(fetchDecision(done, "14.6.0")).toBe("download");
	});

	test("a hard failure gives the version up at once", () => {
		const state = recordAttempt(
			emptyState(),
			"14.5.0",
			{ error: "bot check", hard: true, ok: false },
			now
		);
		expect(fetchDecision(state, "14.5.0")).toBe("gave-up");
	});

	test("the version is given up after three failed runs", () => {
		let state = emptyState();
		for (let run = 1; run <= MAX_FAILED_RUNS; run += 1) {
			expect(fetchDecision(state, "14.5.0")).toBe("download");
			state = recordAttempt(state, "14.5.0", soft, now);
		}
		expect(state.fetches).toEqual([
			{
				error: "503",
				failedRuns: 3,
				lastAttemptAt: now,
				result: "gave-up",
				version: "14.5.0",
			},
		]);
		expect(fetchDecision(state, "14.5.0")).toBe("gave-up");
	});
});
