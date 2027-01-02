import type {
	EntityDetail,
	EntityHistory,
	EntitySummary,
	SearchResult,
	SitemapEntry,
	VersionInfo,
} from "@mocodb/game-data/api";
import {
	type CompactEntity,
	expandEntity,
	recordApiPath,
} from "@mocodb/game-data/compact";
import type { EntityKind } from "@mocodb/game-data/kinds";
import { connection } from "next/server";
import { cache } from "react";

import { ENV } from "@/env";
import { upstreamOrigin } from "@/lib/auth/upstream";
import { buildId } from "@/lib/build-id";
import { cacheLimit } from "@/lib/cache-limit";

/**
 * Read-only client for the Megacharged game API. Server components only. Pages
 * still render at request time, but each answer is kept for as long as the API
 * itself says it may be (five minutes), so a page does not wait on a chain of
 * API round trips. A failed call returns undefined so a page can show its
 * offline state instead of crashing.
 */

const TIMEOUT_MS = 8000;
const TRAILING_SLASH = /\/$/;

/** How long an API answer is reused: the API's own max-age. */
export const API_REVALIDATE_S = 300;

/**
 * Options of a record read that must see a record leave: never kept. The fetch
 * cache does not store a 404, so a kept answer would keep a hidden record's
 * page alive on its last 200 for as long as the disk cache lives (#25).
 */
export const freshFetchInit = (): RequestInit => ({
	cache: "no-store",
	signal: AbortSignal.timeout(TIMEOUT_MS),
});

/** The API paths whose answers are too big for Next.js to keep. */
const limit = cacheLimit();

/**
 * Options of every game API read: kept for a while, and never waited on
 * forever. An answer known to be too big to keep is not offered to the cache.
 */
export const apiFetchInit = (path: string): RequestInit =>
	limit.isTooBig(path)
		? freshFetchInit()
		: {
				next: { revalidate: API_REVALIDATE_S },
				signal: AbortSignal.timeout(TIMEOUT_MS),
			};

/** The JSON of an answer, its size noted for the next read of the path. */
export async function readJson<T>(
	path: string,
	response: Response
): Promise<T> {
	const text = await response.text();
	limit.note(path, Buffer.byteLength(text));
	return JSON.parse(text) as T;
}

export const serverUrl = (): string =>
	ENV.NEXT_PUBLIC_SERVER_URL.replace(TRAILING_SLASH, "");

/**
 * Where server code reads the game API: the direct address inside the
 * deployment when there is one, so a page render does not go out through the
 * public proxy and back; the public address otherwise. Links and pictures on
 * the page keep the public address (serverUrl).
 */
export const apiOrigin = (): string =>
	upstreamOrigin(ENV.API_INTERNAL_URL, serverUrl());

/** Absolute URL of an image path the API hands out, such as a map layout. */
export const apiAsset = (path: string): string => `${serverUrl()}${path}`;

/** The header the API answers each request's id in (apps/server/src/trace.ts). */
const REQUEST_ID_HEADER = "x-request-id";

const SERVER_ERROR = 500;

/**
 * One JSON line on stdout when a game API read fails: the API answered with a
 * server error, or did not answer in time. An answer carries the id the API
 * logged it under, so the two lines can be matched. Reads send no id of their
 * own: the fetch cache keys on every request header, so a new id on each read
 * would make every read miss the cache. An answer under 500, such as a 404,
 * is not a failure.
 */
export function logApiFailure(path: string, failure: unknown): void {
	if (failure instanceof Response && failure.status < SERVER_ERROR) {
		return;
	}
	const detail =
		failure instanceof Response
			? { id: failure.headers.get(REQUEST_ID_HEADER), status: failure.status }
			: { error: String(failure) };
	console.log(
		JSON.stringify({
			build: buildId(),
			kind: "api-failure",
			path: path.split("?", 1)[0],
			ts: new Date().toISOString(),
			...detail,
		})
	);
}

async function get<T>(path: string): Promise<T | undefined> {
	await connection();
	try {
		const response = await fetch(
			`${apiOrigin()}/api${path}`,
			apiFetchInit(path)
		);
		if (!response.ok) {
			logApiFailure(path, response);
			return;
		}
		return await readJson<T>(path, response);
	} catch (error) {
		// The API is down or slow; the caller shows its offline state.
		logApiFailure(path, error);
	}
}

export interface Versions {
	latest?: string;
	versions: VersionInfo[];
}

/** One request per page render: the layout and the page both ask. */
export const getVersions = cache(
	(): Promise<Versions | undefined> => get<Versions>("/versions")
);

/** Kind and slug of every released record of the latest version. */
export async function getSitemapEntries(): Promise<SitemapEntry[] | undefined> {
	const body = await get<{ entries: SitemapEntry[] }>("/sitemap");
	return body?.entries;
}

export async function getEntities(
	kind: EntityKind
): Promise<EntitySummary[] | undefined> {
	const body = await get<{ items: EntitySummary[] }>(`/entities/${kind}`);
	return body?.items;
}

async function fetchEntity(
	kind: EntityKind,
	slug: string,
	initOf: (path: string) => RequestInit
): Promise<EntityDetail | null | undefined> {
	await connection();
	const path = recordApiPath(kind, slug);
	try {
		const response = await fetch(`${apiOrigin()}/api${path}`, initOf(path));
		if (response.status === 404) {
			return null;
		}
		if (!response.ok) {
			logApiFailure(path, response);
			return;
		}
		const body = await readJson<{ entity: CompactEntity }>(path, response);
		return expandEntity(body.entity);
	} catch (error) {
		// The API is down or slow; the caller shows its offline state.
		logApiFailure(path, error);
	}
}

/**
 * One record; null when the API does not know it. Kept for the API's max-age:
 * for the maps, which read many records per render. Asked once per render.
 */
export const getEntity = cache(
	(kind: EntityKind, slug: string): Promise<EntityDetail | null | undefined> =>
		fetchEntity(kind, slug, apiFetchInit)
);

/**
 * One record read straight from the API, for its own page: a record the API
 * hides (a release gate, a takedown) loses its page at once. Asked once per
 * page render: the page's metadata and the page itself both need it.
 */
export const getLiveEntity = cache(
	(kind: EntityKind, slug: string): Promise<EntityDetail | null | undefined> =>
		fetchEntity(kind, slug, freshFetchInit)
);

/** The version history of one record; undefined when the API did not answer or does not know it. */
export async function getHistory(
	kind: EntityKind,
	slug: string
): Promise<EntityHistory | undefined> {
	const body = await get<{ history: EntityHistory }>(
		`/entities/${kind}/${encodeURIComponent(slug)}/history`
	);
	return body?.history;
}

/** A map legend glyph, currency or world icon of the game's own interface. */
export interface UiArt {
	group: string;
	label: string;
	name: string;
	urls: Record<string, string>;
}

/** The game's interface art. Empty while the API has none. */
export async function getUiArt(): Promise<UiArt[]> {
	const body = await get<{ items: UiArt[] }>("/art/ui");
	return body?.items ?? [];
}

export async function search(
	query: string
): Promise<SearchResult[] | undefined> {
	const body = await get<{ results: SearchResult[] }>(
		`/search?q=${encodeURIComponent(query)}`
	);
	return body?.results;
}
