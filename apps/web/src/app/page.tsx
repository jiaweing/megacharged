import type { Metadata } from "next";

import { Offline } from "@/components/game/bits";
import { MapApp } from "@/components/map/map-app";
import { getAtlas, getStage } from "@/lib/map/atlas";
import { type LinkState, readLink } from "@/lib/map/model";

export const metadata: Metadata = {
	description:
		"The interactive mo.co map: every boss, monster, event, chest and quest spot of every area, with spawn timers. Unofficial fan site.",
};

type Search = Promise<Record<string, string | string[] | undefined>>;

/**
 * The home page is the map. The address carries the area, the filters, the
 * picked marker and where the map looks, so every view has its own link.
 */
export default async function Home({ searchParams }: { searchParams: Search }) {
	const link = readLink(await searchParams);
	const [atlas, asked] = await Promise.all([
		getAtlas(),
		link.area ? getStage(link.area) : undefined,
	]);
	if (!atlas) {
		return <Offline what="the map" />;
	}
	// An unknown or retired area in a shared link opens the first map instead:
	// the story map of the first campaign, or one area when that cannot be built.
	const stage =
		asked ??
		(atlas.defaultArea ? await getStage(atlas.defaultArea) : undefined) ??
		(atlas.fallbackArea && atlas.fallbackArea !== atlas.defaultArea
			? await getStage(atlas.fallbackArea)
			: undefined);
	if (!stage) {
		return <Offline what="the map" />;
	}
	const state: LinkState =
		link.area === undefined || link.area === stage.param
			? link
			: { off: link.off };

	return <MapApp atlas={atlas} key={stage.param} link={state} stage={stage} />;
}
