"use client";

import { useEffect, useState } from "react";

import { apiBase } from "@/lib/asset";
import { withSession } from "@/lib/session-id";

/**
 * One read-only answer of the game API, in the browser, for the panels
 * beside the map. Each caller keeps its own store of answers by API path, so
 * a record, diff or history fetched once shows at once the next time; a
 * value the page was opened with goes into that store before the first call.
 *
 * Every component asking for the same path shares one request. Until the
 * browser has said whether it is a phone, both layouts draw the record panel,
 * so two copies ask for the same history at once and one of them leaves a
 * moment later. A shared request is never cancelled when one asker leaves:
 * the answer still lands in the store for the one that stays.
 */

export type ApiStatus = "loading" | "ready" | "missing" | "error";

export interface ApiResult<T> {
	status: ApiStatus;
	value?: T;
}

/** Answers kept for the visit, by API path. */
export type ApiStore<T> = Map<string, T>;

/**
 * Puts a value the page was opened with into a store. In the browser only: on
 * the server a store lives as long as the process, so it would end up holding
 * every record anybody opened.
 */
export function seedStore<T>(store: ApiStore<T>, path: string, value: T): void {
	if (typeof window !== "undefined") {
		store.set(path, value);
	}
}

/** What one request brought back: the JSON body, or that there is none. */
type Answer = { found: true; body: unknown } | { found: false };

/** A read that failed on the way is tried this many more times. */
const RETRIES = 2;
/** Wait before trying again, doubled each time. */
const RETRY_MS = 600;

const inFlight = new Map<string, Promise<Answer>>();

const wait = (ms: number) =>
	new Promise<void>((resolve) => {
		setTimeout(resolve, ms);
	});

async function readOnce(path: string): Promise<Answer> {
	const response = await fetch(`${apiBase()}${path}`, withSession());
	if (response.status === 404) {
		return { found: false };
	}
	if (!response.ok) {
		throw new Error(`the API answered ${response.status}`);
	}
	return { body: await response.json(), found: true };
}

async function readWithRetries(path: string, attempt = 0): Promise<Answer> {
	try {
		return await readOnce(path);
	} catch (error) {
		if (attempt >= RETRIES) {
			throw error;
		}
		await wait(RETRY_MS * 2 ** attempt);
		return readWithRetries(path, attempt + 1);
	}
}

/** One request per path at a time, shared by everyone asking for it. */
function sharedRead(path: string): Promise<Answer> {
	const running = inFlight.get(path);
	if (running) {
		return running;
	}
	const request = readWithRetries(path).finally(() => {
		inFlight.delete(path);
	});
	inFlight.set(path, request);
	return request;
}

/**
 * Starts reading a path into the store before anything asks for it: a
 * pointer resting on a row that opens a record, so the record shows at once
 * when it is pressed. A read that fails is left alone; the panel's own read
 * tries again and shows the error.
 */
export function prefetchApiValue<T>(
	store: ApiStore<T>,
	path: string,
	read: (body: unknown) => T
): void {
	if (store.has(path) || inFlight.has(path)) {
		return;
	}
	sharedRead(path)
		.then((answer) => {
			if (answer.found && !store.has(path)) {
				store.set(path, read(answer.body));
			}
		})
		.catch(() => undefined);
}

export function useApiValue<T>(
	store: ApiStore<T>,
	/** "/api/..." to read; nothing is fetched while it is undefined. */
	path: string | undefined,
	/** The value out of the answer's JSON body. */
	read: (body: unknown) => T
): ApiResult<T> {
	const [loaded, setLoaded] = useState<
		{ path: string; result: ApiResult<T> } | undefined
	>(undefined);

	// biome-ignore lint/correctness/useExhaustiveDependencies: the path names the answer; `read` and `store` are fixed per caller
	useEffect(() => {
		if (!path || store.has(path)) {
			return;
		}
		let here = true;
		const load = async () => {
			try {
				const answer = await sharedRead(path);
				if (!answer.found) {
					if (here) {
						setLoaded({ path, result: { status: "missing" } });
					}
					return;
				}
				const value = store.get(path) ?? read(answer.body);
				store.set(path, value);
				if (here) {
					setLoaded({ path, result: { status: "ready", value } });
				}
			} catch {
				if (here) {
					setLoaded({ path, result: { status: "error" } });
				}
			}
		};
		load();
		return () => {
			here = false;
		};
	}, [path]);

	if (!path) {
		return { status: "loading" };
	}
	const known = store.get(path);
	if (known !== undefined) {
		return { status: "ready", value: known };
	}
	return loaded?.path === path ? loaded.result : { status: "loading" };
}
