"use client";

import { useEffect, useState } from "react";

import { apiBase } from "@/lib/asset";

/**
 * One read-only answer of the game API, in the browser, for the panels
 * beside the map. Each caller keeps its own store of answers by API path, so
 * a record, diff or history fetched once shows at once the next time; a
 * value the page was opened with goes into that store before the first call.
 */

export type ApiStatus = "loading" | "ready" | "missing" | "error";

export interface ApiResult<T> {
	status: ApiStatus;
	value?: T;
}

/** Answers kept for the visit, by API path. */
export type ApiStore<T> = Map<string, T>;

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
		const controller = new AbortController();
		const load = async () => {
			try {
				const response = await fetch(`${apiBase()}${path}`, {
					signal: controller.signal,
				});
				if (response.status === 404) {
					setLoaded({ path, result: { status: "missing" } });
					return;
				}
				if (!response.ok) {
					throw new Error(`the API answered ${response.status}`);
				}
				const value = read(await response.json());
				store.set(path, value);
				setLoaded({ path, result: { status: "ready", value } });
			} catch {
				if (!controller.signal.aborted) {
					setLoaded({ path, result: { status: "error" } });
				}
			}
		};
		load();
		return () => controller.abort();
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
