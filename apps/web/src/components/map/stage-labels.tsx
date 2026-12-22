import type { CSSProperties, ReactNode } from "react";

import type { PlacedLabels } from "@/lib/map/label-items";
import type { StageMarker } from "@/lib/map/model";
import { UNIT } from "@/lib/map/zoom-level";

import { inBox, type TileBox } from "./stage-fit";

/**
 * The names of the pins, where the placement of this zoom level put them
 * (lib/map/label-items.ts): under, over, right of or left of their pin, never
 * over another name or a pin. Only names, no buttons: each pin carries its
 * own name for screen readers. Look: packages/ui map-labels.css.
 */
export function PinLabels({
	byId,
	placed,
	view,
}: {
	byId: ReadonlyMap<string, StageMarker>;
	placed: PlacedLabels["pins"];
	/** Only names in this box (./stage-fit.ts drawBox) are drawn. */
	view?: TileBox;
}) {
	if (placed.size === 0) {
		return null;
	}
	const names: ReactNode[] = [];
	for (const [id, spot] of placed) {
		const marker = byId.get(id);
		if (!(marker && inBox(view, spot.x, spot.y))) {
			continue;
		}
		names.push(
			<span
				aria-hidden="true"
				className="moco-pin-label"
				data-cat={marker.cat}
				data-for={id}
				data-side={spot.side}
				key={id}
				style={
					{
						"--label-dx": `${spot.dx}px`,
						"--label-dy": `${spot.dy}px`,
						"--label-w": `${spot.width}px`,
						translate: `${spot.x * UNIT}px ${spot.y * UNIT}px`,
					} as CSSProperties
				}
			>
				{spot.text}
			</span>
		);
	}
	return <div className="moco-pin-labels">{names}</div>;
}
