import type {
	EntityDetail,
	EntityHistory,
	EntitySummary,
	SearchResult,
	SitemapEntry,
	VersionInfo,
} from "@mocodb/game-data/api";
import type { EntityKind } from "@mocodb/game-data/kinds";
import type { TargetList } from "@mocodb/game-data/targets";
import { connection } from "next/server";
import { cache } from "react";

import { ENV } from "@/env";

/**
 * Read-only client for the Megacharged game API. Server components only. Every call
 * renders the page at request time, and a failed call returns undefined so a
 * page can show its offline state instead of crashing.
 */

const TIMEOUT_MS = 8000;
const TRAILING_SLASH = /\/$/;

export const serverUrl = (): string =>
	ENV.NEXT_PUBLIC_SERVER_URL.replace(TRAILING_SLASH, "");

/** Absolute URL of an image path the API hands out, such as a map layout. */
export const apiAsset = (path: string): string => `${serverUrl()}${path}`;

async function get<T>(path: string): Promise<T | undefined> {
	await connection();
	try {
		const response = await fetch(`${serverUrl()}/api${path}`, {
			cache: "no-store",
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		if (!response.ok) {
			return;
		}
		return (await response.json()) as T;
	} catch {
		// The API is down or slow; the caller shows its offline state.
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

export async function getEntity(
	kind: EntityKind,
	slug: string
): Promise<EntityDetail | null | undefined> {
	await connection();
	try {
		const response = await fetch(
			`${serverUrl()}/api/entities/${kind}/${encodeURIComponent(slug)}`,
			{ cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) }
		);
		if (response.status === 404) {
			return null;
		}
		if (!response.ok) {
			return;
		}
		const body = (await response.json()) as { entity: EntityDetail };
		return body.entity;
	} catch {
		// The API is down or slow; the caller shows its offline state.
	}
}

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

/** Score and time goals of every released rift and dojo (the /leaderboards board). */
export function getTargets(): Promise<TargetList | undefined> {
	return get<TargetList>("/targets");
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
