import { type ChildProcess, spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Readable, Writable } from "node:stream";

/**
 * A headless Chromium driven over the DevTools protocol on a pipe (file
 * descriptors 3 and 4), so no port is opened. Like astcenc it is a local
 * program given by path; it only ever runs our own bundled page on
 * about:blank, with background networking off, and is closed at the end.
 */

const FLAGS = [
	"--headless",
	"--remote-debugging-pipe",
	"--no-first-run",
	"--no-default-browser-check",
	"--disable-background-networking",
	"--disable-component-update",
	"--disable-default-apps",
	"--disable-extensions",
	"--disable-sync",
	"--mute-audio",
	// Software WebGL: the same pixels on every machine, with or without a GPU.
	"--use-angle=swiftshader",
	"--enable-unsafe-swiftshader",
	"--ignore-gpu-blocklist",
];
const CALL_TIMEOUT_MS = 120_000;
const MESSAGE_END = "\0";

interface Pending {
	reject: (error: Error) => void;
	resolve: (value: unknown) => void;
	timer: ReturnType<typeof setTimeout>;
}

export interface Browser {
	/** Calls a protocol method; with `session`, on that attached page. */
	call: <T>(
		method: string,
		params?: Record<string, unknown>,
		session?: string
	) => Promise<T>;
	close: () => Promise<void>;
	/** "HeadlessChrome/<version>" of the running browser. */
	product: string;
}

function connect(child: ChildProcess): Omit<Browser, "close" | "product"> {
	const input = child.stdio[3] as Writable;
	const output = child.stdio[4] as Readable;
	const pending = new Map<number, Pending>();
	let nextId = 1;
	let buffered = "";
	output.setEncoding("utf8");
	output.on("data", (chunk: string) => {
		buffered += chunk;
		let end = buffered.indexOf(MESSAGE_END);
		while (end >= 0) {
			const message = JSON.parse(buffered.slice(0, end)) as {
				error?: { message: string };
				id?: number;
				result?: unknown;
			};
			buffered = buffered.slice(end + 1);
			const waiting = message.id ? pending.get(message.id) : undefined;
			if (waiting && message.id) {
				pending.delete(message.id);
				clearTimeout(waiting.timer);
				if (message.error) {
					waiting.reject(new Error(message.error.message));
				} else {
					waiting.resolve(message.result);
				}
			}
			end = buffered.indexOf(MESSAGE_END);
		}
	});
	child.on("exit", () => {
		for (const waiting of pending.values()) {
			clearTimeout(waiting.timer);
			waiting.reject(new Error("the browser closed"));
		}
		pending.clear();
	});
	const call = <T>(
		method: string,
		params: Record<string, unknown> = {},
		session?: string
	): Promise<T> => {
		const id = nextId;
		nextId += 1;
		return new Promise<T>((resolve, reject) => {
			const timer = setTimeout(() => {
				pending.delete(id);
				reject(new Error(`${method} took over ${CALL_TIMEOUT_MS} ms`));
			}, CALL_TIMEOUT_MS);
			pending.set(id, {
				reject,
				resolve: resolve as (value: unknown) => void,
				timer,
			});
			input.write(
				`${JSON.stringify({ id, method, params, sessionId: session })}${MESSAGE_END}`
			);
		});
	};
	return { call };
}

/** Starts the browser at `executable` with a throwaway profile. */
export async function launchBrowser(executable: string): Promise<Browser> {
	const profile = mkdtempSync(join(tmpdir(), "mocodb-stills-"));
	const child = spawn(
		executable,
		[...FLAGS, `--user-data-dir=${profile}`, "about:blank"],
		{ stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] }
	);
	const exited = new Promise<void>((resolve) => {
		child.once("exit", () => resolve());
	});
	const started = new Promise<void>((resolve, reject) => {
		child.once("error", reject);
		child.once("spawn", () => resolve());
	});
	await started;
	const { call } = connect(child);
	const close = async () => {
		if (child.exitCode === null) {
			await call("Browser.close").catch(() => child.kill());
			await exited;
		}
		rmSync(profile, { force: true, recursive: true });
	};
	try {
		const { product } = await call<{ product: string }>("Browser.getVersion");
		return { call, close, product };
	} catch (error) {
		child.kill();
		await exited;
		rmSync(profile, { force: true, recursive: true });
		throw error;
	}
}
