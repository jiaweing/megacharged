import { headers } from "next/headers";

import { Offline } from "@/components/game/bits";
import { MapApp } from "@/components/map/map-app";
import { seedMarkers, stageSig } from "@/lib/map/seed-markers";
import { isPhoneAgent } from "@/lib/phone-agent";
import { loadScreen, type ScreenSeed } from "@/lib/screen/load";

import { TopBar } from "./top-bar";

export type ScreenQuery = Record<string, string | string[] | undefined>;

/**
 * The one map screen, as every address of the app renders it: "/", "/db",
 * "/db/[kind]", "/db/[kind]/[slug]", "/patches" and "/patches/[version]".
 * The path picks what is open beside
 * the map, `seed` hands that list or record over already fetched, and `home`
 * is the map a record opens on when its address names none.
 */
export async function MapScreen({
	home,
	query,
	seed,
}: {
	home?: { area: string; focus?: string };
	query: ScreenQuery;
	seed?: ScreenSeed;
}) {
	const [data, asker] = await Promise.all([loadScreen(query, home), headers()]);
	if (!data) {
		return (
			<>
				<TopBar />
				<Offline what="the map" />
			</>
		);
	}
	const asked = Array.isArray(query.q) ? query.q[0] : query.q;
	// Only the first view's markers ride in the page; the map loads the rest.
	const stage = {
		...data.stage,
		markerSig: stageSig(data.stage),
		markers: seedMarkers(data.stage, data.link),
	};
	return (
		<MapApp
			atlas={data.atlas}
			counts={data.counts}
			faces={data.faces}
			glyphs={data.glyphs}
			initialQuery={asked?.trim() || undefined}
			key={data.stage.param}
			latest={data.gameVersion}
			link={data.link}
			phoneAsks={isPhoneAgent(asker.get("user-agent"))}
			seed={seed}
			stage={stage}
			versions={data.versions}
		/>
	);
}
