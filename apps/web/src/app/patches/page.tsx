import type { Metadata } from "next";

import { MapScreen, type ScreenQuery } from "@/components/screen/map-screen";

export const metadata: Metadata = {
	description:
		"Every mo.co game version in mocodb and what changed in its released content.",
	title: "Game versions",
};

/** The list of game versions, in the panel beside the map. */
export default async function PatchesPage({
	searchParams,
}: {
	searchParams: Promise<ScreenQuery>;
}) {
	return <MapScreen query={await searchParams} />;
}
