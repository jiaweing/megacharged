import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { MapScreen, type ScreenQuery } from "@/components/screen/map-screen";
import { getDiff } from "@/lib/game/patch-api";
import { getVersions } from "@/lib/game-api";
import { hasHistory } from "@/lib/screen/panel-state";

type Params = Promise<{ version: string }>;

export async function generateMetadata({
	params,
}: {
	params: Params;
}): Promise<Metadata> {
	const { version } = await params;
	return {
		description: `What changed in mo.co ${version}: added, changed and removed released content.`,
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
	if (versions && !hasHistory(versions.versions)) {
		redirect("/db");
	}
	return (
		<MapScreen query={await searchParams} seed={diff ? { diff } : undefined} />
	);
}
