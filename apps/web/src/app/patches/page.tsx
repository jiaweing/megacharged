import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { MapScreen, type ScreenQuery } from "@/components/screen/map-screen";
import { getVersions } from "@/lib/game-api";
import { hasHistory } from "@/lib/screen/panel-state";

export const metadata: Metadata = {
	description:
		"Every mo.co game version in mocodb and what changed in its released content.",
	title: "Game versions",
};

/**
 * The list of game versions, in the panel beside the map. One version has
 * nothing to be compared with, so until a second one is read the address
 * opens the browse index instead.
 */
export default async function PatchesPage({
	searchParams,
}: {
	searchParams: Promise<ScreenQuery>;
}) {
	const versions = await getVersions();
	if (versions && !hasHistory(versions.versions)) {
		redirect("/db");
	}
	return <MapScreen query={await searchParams} />;
}
