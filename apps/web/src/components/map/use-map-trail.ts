import { useEffect } from "react";

import { trail } from "@/lib/trail";

/**
 * Tells the tab's trail (lib/trail.ts) which map is on screen, the layers it
 * shows and the record open beside it, so an error report can say where it
 * broke. Draws nothing.
 */
export function useMapTrail({
	layers,
	map,
	record,
}: {
	layers: string[];
	map: string;
	/** As kind/slug. */
	record: string | undefined;
}) {
	const shown = layers.join(",");
	useEffect(() => {
		trail.mapShown(map, shown ? shown.split(",") : []);
	}, [map, shown]);
	useEffect(() => {
		trail.recordOpened(record);
	}, [record]);
}
