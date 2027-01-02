import { patchHasChanges } from "@mocodb/game-data/site";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { MapScreen, type ScreenQuery } from "@/components/screen/map-screen";
import { getDiff } from "@/lib/game/patch-api";
import { patchesClosed } from "@/lib/game/patch-gate";
import { patchView } from "@/lib/game/patch-view";
import { getVersions } from "@/lib/game-api";

type Params = Promise<{ version: string }>;

export async function generateMetadata({
	params,
}: {
	params: Params;
}): Promise<Metadata> {
	const { version } = await params;
	const versions = await getVersions();
	const info = versions?.versions.find(
		(entry) => entry.gameVersion === decodeURIComponent(version)
	);
	return {
		alternates: { canonical: `/patches/${version}` },
		description: `What changed in mo.co ${version}: added, changed and removed released content.`,
		// A version with nothing to list stays out of search, as it does out of
		// the sitemap. Unknown while the API is down: the page is left as it is.
		...(info && !patchHasChanges(info)
			? { robots: { follow: true, index: false } }
			: {}),
		title: `Version ${version}`,
	};
}

/** One game version and what it changed, in the panel beside the map. */
export default async function PatchPage({
	params,
	searchParams,
}: {
	params: Params;
	searchParams: Promise<ScreenQuery>;
}) {
	const { version } = await params;
	const [diff, versions] = await Promise.all([
		getDiff(decodeURIComponent(version)),
		getVersions(),
	]);
	// Null: the API answered and does not know this version.
	if (diff === null) {
		notFound();
	}
	// The only version has nothing to be compared with: the browse index opens.
	if (patchesClosed(versions)) {
		redirect("/db");
	}
	return (
		<MapScreen
			query={await searchParams}
			seed={diff ? { diff: patchView(diff) } : undefined}
		/>
	);
}
