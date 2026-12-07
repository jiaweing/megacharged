import type { ZoneKind } from "@mocodb/game-data/zone";
import { type CSSProperties, type MouseEvent, useMemo } from "react";

import type { StageMarker, StageZone } from "@/lib/map/model";
import { type LabelObstacle, placeLabels } from "@/lib/map/zone-labels";
import { levelTilePx, zonePath } from "@/lib/map/zone-render";

import { UNIT } from "./stage-model";

/**
 * Areas with a real shape (Chaos Fog, safe areas, quest regions), drawn under
 * the pins. One SVG in tile units sits in the map's moving layer, so a zoom
 * only scales it with the layer: no layout, no redraw per frame. Outlines are
 * simplified to what the zoom can show, and swapped only when the zoom level
 * changes. Each name is a button on the zone's visual centre, shown when it
 * fits inside the zone at that zoom and keeps clear of the pins.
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

/** A zone with its outline at the current zoom level (none for a circle). */
interface ShapedZone {
	marker: StageMarker;
	path?: string;
	shape: StageZone;
}

/** A zone as drawn this render: picked, or picked out with its group. */
interface DrawnZone extends ShapedZone {
	active: boolean;
	hit: boolean;
}

export function ZoneLayer({
	focus,
	level,
	markers,
	obstacles,
	onSelect,
	selectedId,
	worldH,
	worldW,
	zones,
}: {
	/** Group id picked out: other zones step back. */
	focus?: string;
	/** Zoom level from zoneLevel() (lib/map/zone-render.ts). */
	level: number;
	/** The zone markers to draw (markers with `z`), already filtered. */
	markers: StageMarker[];
	/** Pins and count bubbles on screen, in tiles: names keep clear of them. */
	obstacles: readonly LabelObstacle[];
	onSelect?: (id: string | undefined) => void;
	selectedId?: string;
	worldH: number;
	worldW: number;
	zones: StageZone[];
}) {
	// Biggest first, so a small zone inside a big one stays on top and clickable.
	const drawn = useMemo(() => {
		const list: ShapedZone[] = [];
		for (const marker of markers) {
			const shape = marker.z === undefined ? undefined : zones[marker.z];
			if (!shape) {
				continue;
			}
			const path = shape.circle ? undefined : zonePath(shape, level);
			if (path === "") {
				continue;
			}
			list.push({ marker, path, shape });
		}
		return list.sort((a, b) => b.shape.room - a.shape.room);
	}, [level, markers, zones]);

	const items: DrawnZone[] = useMemo(
		() =>
			drawn.map((zone) => ({
				...zone,
				active: zone.marker.id === selectedId,
				hit: focus !== undefined && zone.marker.g === focus,
			})),
		[drawn, focus, selectedId]
	);

	// Names keep clear of the pins and of each other (lib/map/zone-labels.ts).
	const spots = useMemo(
		() =>
			placeLabels(
				items.map((zone) => ({
					circle: zone.shape.circle,
					id: zone.marker.id,
					label: zone.marker.label,
					must: zone.active || zone.hit,
					rings: zone.shape.rings,
					room: zone.shape.room,
					x: zone.marker.x,
					y: zone.marker.y,
				})),
				obstacles,
				levelTilePx(level)
			),
		[items, level, obstacles]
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
							style={{ left: spot.x * UNIT, top: spot.y * UNIT }}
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
