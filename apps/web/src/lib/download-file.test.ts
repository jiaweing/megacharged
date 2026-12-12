import { describe, expect, test } from "bun:test";

import { bodySize, type DownloadHost, downloadFile } from "./download-file";

/*
 * The download button shows real progress only. These tests hold the helper
 * to that: progress is bytes arrived over the file's size, nothing is
 * reported when the size cannot be counted, and files the page may not read
 * or that are too big go to the browser's own download.
 */

const streamOf = (chunks: number[]) =>
	new ReadableStream<Uint8Array>({
		start(controller) {
			for (const size of chunks) {
				controller.enqueue(new Uint8Array(size));
			}
			controller.close();
		},
	});

const fakeHost = (respond: () => Promise<Response>) => {
	const calls = {
		native: [] as [string, string][],
		saved: [] as { name: string; size: number; type: string }[],
	};
	const host: DownloadHost = {
		fetch: respond,
		native: (url, name) => {
			calls.native.push([url, name]);
		},
		save: (blob, name) => {
			calls.saved.push({ name, size: blob.size, type: blob.type });
		},
	};
	return { calls, host };
};

describe("bodySize", () => {
	test("reads Content-Length of an uncompressed body", () => {
		expect(bodySize(new Headers({ "content-length": "1234" }))).toBe(1234);
		expect(
			bodySize(
				new Headers({ "content-encoding": "identity", "content-length": "9" })
			)
		).toBe(9);
	});

	test("is unknown when compressed, missing or nonsense", () => {
		expect(
			bodySize(
				new Headers({ "content-encoding": "gzip", "content-length": "500" })
			)
		).toBeNull();
		expect(bodySize(new Headers())).toBeNull();
		expect(bodySize(new Headers({ "content-length": "abc" }))).toBeNull();
		expect(bodySize(new Headers({ "content-length": "0" }))).toBeNull();
	});
});

describe("downloadFile", () => {
	test("reports the share of bytes arrived and saves the file", async () => {
		const { calls, host } = fakeHost(() =>
			Promise.resolve(
				new Response(streamOf([25, 25, 50]), {
					headers: { "content-length": "100", "content-type": "image/png" },
				})
			)
		);
		const reports: number[] = [];
		const outcome = await downloadFile(
			"/brand/a.png",
			"a.png",
			(value) => reports.push(value),
			host
		);
		expect(outcome).toBe("saved");
		expect(reports).toEqual([0.25, 0.5, 1]);
		expect(calls.saved).toEqual([{ name: "a.png", size: 100, type: "image/png" }]);
		expect(calls.native).toEqual([]);
	});

	test("reports nothing it cannot count, then saves", async () => {
		const { calls, host } = fakeHost(() =>
			Promise.resolve(
				new Response(streamOf([10, 10]), {
					headers: { "content-encoding": "gzip", "content-length": "7" },
				})
			)
		);
		const reports: number[] = [];
		const outcome = await downloadFile(
			"/brand/a.svg",
			"a.svg",
			(value) => reports.push(value),
			host
		);
		expect(outcome).toBe("saved");
		expect(reports).toEqual([]);
		expect(calls.saved.map((file) => file.size)).toEqual([20]);
	});

	test("hands a file over the limit to the browser", async () => {
		const { calls, host } = fakeHost(() =>
			Promise.resolve(
				new Response(streamOf([1]), { headers: { "content-length": "5000" } })
			)
		);
		const outcome = await downloadFile(
			"/big.zip",
			"big.zip",
			() => undefined,
			host,
			1000
		);
		expect(outcome).toBe("started");
		expect(calls.native).toEqual([["/big.zip", "big.zip"]]);
		expect(calls.saved).toEqual([]);
	});

	test("hands a file the page may not read to the browser", async () => {
		const { calls, host } = fakeHost(() =>
			Promise.reject(new TypeError("Failed to fetch"))
		);
		const outcome = await downloadFile(
			"https://elsewhere.example/a.glb",
			"a.glb",
			() => undefined,
			host
		);
		expect(outcome).toBe("started");
		expect(calls.native).toEqual([["https://elsewhere.example/a.glb", "a.glb"]]);
	});

	test("a missing file throws and saves nothing", async () => {
		const { calls, host } = fakeHost(() =>
			Promise.resolve(new Response("gone", { status: 404 }))
		);
		await expect(
			downloadFile("/brand/none.png", "none.png", () => undefined, host)
		).rejects.toThrow("404");
		expect(calls.saved).toEqual([]);
		expect(calls.native).toEqual([]);
	});
});
