import type { ZoneKind } from "@mocodb/game-data/zone";
import { type CSSProperties, type MouseEvent, useMemo } from "react";

import type { PlacedLabels } from "@/lib/map/label-items";
import { UNIT } from "@/lib/map/zoom-level";

import type { ShapedZone } from "./use-map-layout";

/**
 * Areas with a real shape (Chaos Fog, safe areas, quest regions), drawn under
 * the pins. One SVG in tile units sits in the map's moving layer, so a zoom
 * only scales it with the layer: no layout, no redraw per frame. Outlines are
 * simplified to what the zoom can show, and swapped only when the zoom level
 * changes (./use-map-layout.ts). Each name is a button where the map's one
 * placement pass put it (lib/map/label-items.ts): on the zone's visual
 * centre or another spot inside it, clear of pins and of every other name.
 *
 * Look: map-zones.css in packages/ui. Hooks per zone: the class
 * `moco-zone-<kind>` and `data-zone-kind`, `data-zone-id`, `data-active`,
 * `data-hit` on the shape and on its name.
 */

/** Class name part of each zone kind: `moco-zone-chaos-fog` and so on. */
export const ZONE_KIND_CLASS: Record<ZoneKind, string> = {
	chaosFog: "moco-zone-chaos-fog",
	questArea: "moco-zone-quest-area",
	safeZone: "moco-zone-safe-zone",
};

/** A zone as drawn this render: picked, or picked out with its group. */
interface DrawnZone extends ShapedZone {
	active: boolean;
	hit: boolean;
}

export function ZoneLayer({
	drawn,
	focus,
	onSelect,
	selectedId,
	spots,
	worldH,
	worldW,
}: {
	/** The zones to draw at this level, biggest first, so a small zone inside a big one stays on top and clickable. */
	drawn: readonly ShapedZone[];
	/** Group id picked out: other zones step back. */
	focus?: string;
	onSelect?: (id: string | undefined) => void;
	selectedId?: string;
	/** Where each zone's name goes, by zone marker id; a name left out has none. */
	spots: PlacedLabels["zones"];
	worldH: number;
	worldW: number;
}) {
	const items: DrawnZone[] = useMemo(
		() =>
			drawn.map((zone) => ({
				...zone,
				active: zone.marker.id === selectedId,
				hit: focus !== undefined && zone.marker.g === focus,
			})),
		[drawn, focus, selectedId]
	);

	if (items.length === 0) {
		return null;
	}
	const pick = (zone: DrawnZone) => () =>
		onSelect?.(zone.active ? undefined : zone.marker.id);
	const hooks = (zone: DrawnZone) => ({
		"data-active": zone.active ? "" : undefined,
		"data-hit": zone.hit ? "" : undefined,
		"data-zone-id": zone.marker.id,
		"data-zone-kind": zone.shape.kind,
	});

	// One listener for every shape: the shape that was hit names its zone.
	const onShape = (event: MouseEvent<SVGSVGElement>) => {
		const id = (event.target as Element)
			.closest("[data-zone-id]")
			?.getAttribute("data-zone-id");
		const zone = items.find((item) => item.marker.id === id);
		if (zone) {
			pick(zone)();
		}
	};

	return (
		<>
			<svg
				aria-hidden="true"
				className="moco-zones"
				height={worldH}
				onClick={onShape}
				preserveAspectRatio="none"
				style={{ "--zone-unit": UNIT } as CSSProperties}
				viewBox={`0 0 ${worldW / UNIT} ${worldH / UNIT}`}
				width={worldW}
			>
				{items.map((zone) => {
					const className = `moco-zone-shape ${ZONE_KIND_CLASS[zone.shape.kind]}`;
					const { circle } = zone.shape;
					return circle ? (
						<circle
							className={className}
							cx={circle.x}
							cy={circle.y}
							key={zone.marker.id}
							r={circle.r}
							{...hooks(zone)}
						/>
					) : (
						<path
							className={className}
							d={zone.path}
							fillRule="evenodd"
							key={zone.marker.id}
							{...hooks(zone)}
						/>
					);
				})}
			</svg>
			<div className="moco-zone-labels">
				{items.map((zone) => {
					const spot = spots.get(zone.marker.id);
					return spot ? (
						<button
							aria-label={zone.marker.label}
							aria-pressed={zone.active}
							className={`moco-zone-label ${ZONE_KIND_CLASS[zone.shape.kind]}`}
							key={zone.marker.id}
							onClick={pick(zone)}
							style={
								{
									"--label-w": `${spot.hw * 2}px`,
									translate: `calc(${spot.x * UNIT}px - 50%) calc(${spot.y * UNIT}px - 50%)`,
								} as CSSProperties
							}
							tabIndex={zone.active ? 0 : -1}
							type="button"
							{...hooks(zone)}
						>
							{zone.marker.label}
						</button>
					) : null;
				})}
			</div>
		</>
	);
}
