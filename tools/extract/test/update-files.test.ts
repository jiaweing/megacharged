import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { sha256File } from "../src/extract";
import { checkFreeDisk, freeBytes } from "../src/update/disk";
import { HANDOVER_ENTRIES, unpackHandover } from "../src/update/handover";
import { chooseInboxFile, rejectFile, SETTLE_MS } from "../src/update/inbox";
import {
	acquireLock,
	isStale,
	LOCK_FILE,
	type LockDeps,
} from "../src/update/lock";
import { resultOf } from "../src/update/outcome";
import {
	extractTarGz,
	safeEntryPath,
	tarHeader,
	writeTarGz,
} from "../src/update/tar";
import { tempDir } from "./helpers";

const GB = 1024 ** 3;
const ESCAPE_MESSAGE = /leaves the unpack folder|absolute path/;

describe("lock", () => {
	const deps = (over: Partial<LockDeps> = {}): LockDeps => ({
		host: "box",
		isAlive: () => true,
		maxAgeMs: 60_000,
		now: () => new Date("2026-12-05T06:00:00Z"),
		pid: 100,
		...over,
	});
	const lock = (over: object = {}) => ({
		command: "run",
		host: "box",
		pid: 42,
		startedAt: "2026-12-05T05:59:30Z",
		...over,
	});

	test("one run at a time", () => {
		const dir = tempDir();
		const release = acquireLock(dir, "run", deps());
		expect(existsSync(join(dir, LOCK_FILE))).toBe(true);
		expect(() => acquireLock(dir, "run", deps({ pid: 101 }))).toThrow(
			"another run holds the lock"
		);
		release();
		acquireLock(dir, "run", deps({ pid: 101 }))();
	});

	test("a lock whose process is gone is stale", () => {
		expect(isStale(lock(), deps())).toBe(false);
		expect(isStale(lock(), deps({ isAlive: () => false }))).toBe(true);
		/* Our own pid in the lock is an earlier process (a restarted container). */
		expect(isStale(lock({ pid: 100 }), deps())).toBe(true);
	});

	test("a lock of another host is stale only when old", () => {
		const other = lock({ host: "container-1" });
		expect(isStale(other, deps({ isAlive: () => false }))).toBe(false);
		expect(
			isStale(other, deps({ now: () => new Date("2026-12-05T07:00:00Z") }))
		).toBe(true);
		expect(isStale(null, deps())).toBe(true);
	});

	test("a stale lock is taken over", () => {
		const dir = tempDir();
		writeFileSync(join(dir, LOCK_FILE), JSON.stringify(lock()));
		const release = acquireLock(dir, "run", deps({ isAlive: () => false }));
		expect(JSON.parse(readFileSync(join(dir, LOCK_FILE), "utf8")).pid).toBe(
			100
		);
		release();
	});
});

describe("free disk", () => {
	test("a short disk stops the run with a clear error", () => {
		expect(() => checkFreeDisk("/work", 10 * GB, () => 4 * GB)).toThrow(
			"only 4.0 GB free for /work; the run needs 10.0 GB"
		);
		expect(() => checkFreeDisk("/work", 10 * GB, () => 11 * GB)).not.toThrow();
	});

	test("measures the nearest existing folder", () => {
		expect(freeBytes(join(tempDir(), "not", "yet"))).toBeGreaterThan(0);
	});
});

describe("inbox", () => {
	const now = 1_000_000_000;
	const file = (name: string, ageMs: number) => ({
		isFile: true,
		mtimeMs: now - ageMs,
		name,
	});

	test("takes the newest settled game file", () => {
		const choice = chooseInboxFile(
			[
				file("old.xapk", SETTLE_MS * 10),
				file("new.apkm", SETTLE_MS * 2),
				file("copying.xapk", 1000),
				file("download.xapk.part", SETTLE_MS * 3),
				file(".hidden.xapk", SETTLE_MS * 3),
				file("notes.txt", SETTLE_MS * 3),
				{ isFile: false, mtimeMs: 0, name: "rejected" },
			],
			now
		);
		expect(choice.chosen).toBe("new.apkm");
		expect(
			Object.fromEntries(choice.skipped.map((s) => [s.name, s.reason]))
		).toEqual({
			".hidden.xapk": "incomplete download or copy",
			"copying.xapk": "still being written",
			"download.xapk.part": "incomplete download or copy",
			"notes.txt": "not an .apk, .apkm, .xapk or .apks file",
			rejected: "not a file",
		});
	});

	test("an empty inbox has no choice", () => {
		expect(chooseInboxFile([], now).chosen).toBeUndefined();
	});

	test("a refused file moves to inbox/rejected with its reason", () => {
		const inbox = tempDir();
		const path = join(inbox, "game.xapk");
		writeFileSync(path, "x");
		const target = rejectFile(inbox, path, "signer is not Supercell");
		expect(target).toBe(join(inbox, "rejected", "game.xapk"));
		expect(existsSync(path)).toBe(false);
		expect(readFileSync(`${target}.reason.txt`, "utf8")).toContain(
			"signer is not Supercell"
		);
	});
});

/** A gzipped tarball with raw entries, for the refusal tests. */
const rawTarball = (
	entries: { name: string; body?: string; type?: string }[]
) => {
	const parts: Buffer[] = [];
	for (const { name, body = "", type = "0" } of entries) {
		const header = tarHeader("manifest.json", body.length, type);
		header.fill(0, 0, 100);
		header.write(name, 0, 100);
		header.fill(0x20, 148, 156);
		let sum = 0;
		for (const byte of header) {
			sum += byte;
		}
		header.write(`${sum.toString(8).padStart(6, "0")}\0 `, 148);
		parts.push(header, Buffer.from(body));
		parts.push(Buffer.alloc((512 - (body.length % 512)) % 512));
	}
	parts.push(Buffer.alloc(1024));
	const path = join(tempDir(), "raw.tar.gz");
	writeFileSync(path, gzipSync(Buffer.concat(parts)));
	return path;
};

const refusal = async (promise: Promise<unknown>): Promise<string> => {
	try {
		await promise;
	} catch (error) {
		expect(resultOf(error)).toBe("refused");
		return (error as Error).message;
	}
	throw new Error("not refused");
};

describe("tarball", () => {
	const allowed = new Set(HANDOVER_ENTRIES);
	const sample = () => {
		const root = tempDir();
		mkdirSync(join(root, "tables", "csv_logic"), { recursive: true });
		mkdirSync(join(root, "_apks"));
		writeFileSync(join(root, "manifest.json"), '{"gameVersion":"1.0.0"}');
		writeFileSync(join(root, "tables", "csv_logic", "gear.json"), "[]");
		writeFileSync(join(root, "_apks", "base.apk"), "not packed");
		/* Over 100 bytes: written with the ustar prefix field. */
		const long = `${"x".repeat(70)}/${"y".repeat(60)}.json`;
		mkdirSync(join(root, "tables", "x".repeat(70)));
		writeFileSync(join(root, "tables", long), "{}");
		return { long, root };
	};

	test("round trip keeps only the listed entries and is the same each time", async () => {
		const { long, root } = sample();
		const first = join(tempDir(), "a.tar.gz");
		const second = join(tempDir(), "b.tar.gz");
		await writeTarGz(root, [...HANDOVER_ENTRIES], first);
		await writeTarGz(root, [...HANDOVER_ENTRIES], second);
		expect(await sha256File(first)).toBe(await sha256File(second));
		const out = tempDir();
		const unpacked = await extractTarGz(first, out, {
			allowedTop: allowed,
			maxBytes: 1000,
		});
		expect(unpacked.files).toBe(3);
		expect(readFileSync(join(out, "tables", long), "utf8")).toBe("{}");
		expect(existsSync(join(out, "_apks"))).toBe(false);
	});

	test("refuses paths that leave the unpack folder", async () => {
		for (const name of ["../evil.json", "tables/../../evil", "/etc/passwd"]) {
			// biome-ignore lint/performance/noAwaitInLoops: three small cases in order
			const message = await refusal(
				extractTarGz(rawTarball([{ name }]), tempDir(), {
					allowedTop: allowed,
					maxBytes: 100,
				})
			);
			expect(message).toMatch(ESCAPE_MESSAGE);
		}
		expect(() => safeEntryPath(tempDir(), "C:/x", allowed)).toThrow(
			"absolute path"
		);
	});

	test("refuses links, unexpected entries, oversize and cut tarballs", async () => {
		const limits = { allowedTop: allowed, maxBytes: 4 };
		expect(
			await refusal(
				extractTarGz(
					rawTarball([{ name: "maps/link", type: "2" }]),
					tempDir(),
					limits
				)
			)
		).toContain("not a plain file");
		expect(
			await refusal(
				extractTarGz(
					rawTarball([{ name: "_apks/base.apk" }]),
					tempDir(),
					limits
				)
			)
		).toContain("unexpected entry");
		expect(
			await refusal(
				extractTarGz(
					rawTarball([{ body: "too long", name: "manifest.json" }]),
					tempDir(),
					limits
				)
			)
		).toContain("unpacked size");
		const cut = join(tempDir(), "cut.tar.gz");
		writeFileSync(cut, gzipSync(tarHeader("manifest.json", 10, "0")));
		expect(
			await refusal(extractTarGz(cut, tempDir(), { ...limits, maxBytes: 100 }))
		).toContain("ends early");
	});

	test("the hand-over is checked by SHA-256 before anything is unpacked", async () => {
		const { root } = sample();
		const tarball = join(tempDir(), "h.tar.gz");
		await writeTarGz(root, [...HANDOVER_ENTRIES], tarball);
		const out = join(tempDir(), "out");
		const message = await refusal(unpackHandover(tarball, "0".repeat(64), out));
		expect(message).toContain("nothing unpacked");
		expect(existsSync(out)).toBe(false);
		await unpackHandover(tarball, await sha256File(tarball), out);
		expect(existsSync(join(out, "manifest.json"))).toBe(true);
	});
});
