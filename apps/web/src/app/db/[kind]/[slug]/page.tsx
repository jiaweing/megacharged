import {
	type EntityKind,
	KIND_INFO,
	kindFromPath,
} from "@mocodb/game-data/kinds";
import type { Metadata } from "next";
import { notFound, permanentRedirect, redirect } from "next/navigation";

import { MapScreen, type ScreenQuery } from "@/components/screen/map-screen";
import { getEntity } from "@/lib/game-api";
import { entityHref } from "@/lib/kind-style";
import { getStage } from "@/lib/map/atlas";
import { homeOf } from "@/lib/screen/load";
import { withQuery } from "@/lib/screen/panel-path";

type Params = Promise<{ kind: string; slug: string }>;

const VOWEL_START = /^[aeiou]/i;

/** "a boss", "an area": a kind label in lower case after its article. */
const withArticle = (label: string) =>
	`${VOWEL_START.test(label) ? "an" : "a"} ${label.toLowerCase()}`;

export async function generateMetadata({
	params,
}: {
	params: Params;
}): Promise<Metadata> {
	const { kind: path, slug } = await params;
	const kind = kindFromPath(path);
	if (!kind) {
		return {};
	}
	const entity = await getEntity(kind, slug);
	if (!entity) {
		return { title: KIND_INFO[kind].label };
	}
	return {
		alternates: { canonical: entityHref(kind, entity.slug) },
		description:
			entity.description ??
			`${entity.name}, ${withArticle(KIND_INFO[kind].label)} in mo.co.`,
		// A record that left the game keeps its page for the patch notes, out of search.
		...(entity.removedInVersion ? { robots: { index: false } } : {}),
		title: `${entity.name} (${KIND_INFO[kind].label})`,
	};
}

/**
 * Kinds whose records moved to a kind of their own: the dojos were listed
 * with the rifts until the 14.4.0 data told them apart.
 */
const MOVED_TO: Partial<Record<EntityKind, EntityKind>> = { rift: "dojo" };

/** Sends the old address of a record that changed kind to its new one; else a 404. */
async function movedOrMissing(
	kind: EntityKind,
	slug: string,
	query: ScreenQuery
): Promise<never> {
	const now = MOVED_TO[kind];
	if (now && (await getEntity(now, slug))) {
		permanentRedirect(withQuery(entityHref(now, slug), query));
	}
	notFound();
}

/**
 * The record pages of before 7 Dec 2026 chose a place with "?area=<slug>".
 * That slug can be an area, a rift or a dojo; the map names the last two
 * with a prefix.
 */
async function oldAreaChoice(
	value: string | string[] | undefined
): Promise<string | undefined> {
	const slug = Array.isArray(value) ? value[0] : value;
	if (!slug) {
		return;
	}
	const params = [slug, `rift:${slug}`, `dojo:${slug}`];
	const stages = await Promise.all(params.map((param) => getStage(param)));
	return params.find((_, index) => stages[index]);
}

/**
 * One record, open beside the map. The map shows where it is: a place opens
 * its own map, a creature the place it spawns in most with only its spawn
 * points shown. A record without a place opens over the first map.
 */
export default async function RecordPage({
	params,
	searchParams,
}: {
	params: Params;
	searchParams: Promise<ScreenQuery>;
}) {
	const [{ kind: path, slug }, query] = await Promise.all([
		params,
		searchParams,
	]);
	const kind = kindFromPath(path);
	if (!kind) {
		notFound();
	}
	const entity = await getEntity(kind, slug);
	if (entity === null) {
		await movedOrMissing(kind, slug, query);
	}
	// The API did not answer: the screen still opens and the panel offers a retry.
	if (!entity) {
		return <MapScreen query={query} />;
	}
	// An old slug of a renamed record answers with the record as it is now.
	if (entity.slug !== slug) {
		redirect(withQuery(entityHref(kind, entity.slug), query));
	}
	const home = homeOf(entity);
	const chosen = query.a ? undefined : await oldAreaChoice(query.area);
	return (
		<MapScreen
			home={
				chosen ? { area: chosen, focus: `${entity.kind}:${entity.key}` } : home
			}
			query={query}
			seed={{ entity }}
		/>
	);
}
