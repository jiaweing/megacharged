import { cn } from "@mocodb/ui/lib/utils";
import type { CSSProperties, ReactNode, Ref } from "react";

import type { Ground, StageGroup, StageMarker } from "@/lib/map/model";

import { CATEGORY_STYLE, GlyphMark } from "./category-style";
import { UNIT } from "./stage-model";

/** The moving layer of the map: ground, zones, pins and the card of the picked pin. */
export function StageWorld({
	focus,
	ground,
	groups,
	markers,
	onSelect,
	popup,
	popupClassName,
	ref,
	selectedId,
	worldH,
	worldW,
}: {
	focus?: string;
	ground: Ground;
	groups: StageGroup[];
	markers: StageMarker[];
	onSelect?: (id: string | undefined) => void;
	popup?: ReactNode;
	popupClassName?: string;
	ref: Ref<HTMLDivElement>;
	selectedId?: string;
	worldH: number;
	worldW: number;
}) {
	const byId = new Map(groups.map((group) => [group.id, group]));
	const selected = markers.find((marker) => marker.id === selectedId);
	const zones = markers.filter(
		(marker) =>
			marker.bounds &&
			(marker.id === selectedId || (focus !== undefined && marker.g === focus))
	);

	return (
		<div
			className="moco-map-world"
			ref={ref}
			style={{ height: worldH, width: worldW }}
		>
			{ground.artUrl ? (
				// biome-ignore lint/performance/noImgElement: map art comes from the game API at its own size
				<img
					alt=""
					className="moco-ground-art"
					draggable={false}
					height={worldH}
					src={ground.artUrl}
					width={worldW}
				/>
			) : null}
			{!ground.artUrl && ground.maskUrl ? (
				<div
					aria-hidden="true"
					style={{ "--mask": `url("${ground.maskUrl}")` } as CSSProperties}
				>
					<div className="moco-ground-lip" />
					<div className="moco-ground-fill" />
				</div>
			) : null}

			{zones.map((marker) => {
				const [minX, minY, maxX, maxY] = marker.bounds ?? [0, 0, 0, 0];
				return (
					<span
						aria-hidden="true"
						className="moco-zone"
						key={`zone-${marker.id}`}
						style={
							{
								"--zone": CATEGORY_STYLE[marker.cat].color,
								height: (maxY - minY + 1) * UNIT,
								left: minX * UNIT,
								top: minY * UNIT,
								width: (maxX - minX + 1) * UNIT,
							} as CSSProperties
						}
					/>
				);
			})}

			{markers.map((marker) => {
				const look = CATEGORY_STYLE[marker.cat];
				const Fallback = look.glyph;
				const group = byId.get(marker.g);
				const active = marker.id === selectedId;
				let mark = <Fallback />;
				if (group?.iconUrl) {
					mark = (
						// biome-ignore lint/performance/noImgElement: game icons come from the game API at their final size
						<img
							alt=""
							decoding="async"
							height={96}
							loading="lazy"
							src={group.iconUrl}
							width={96}
						/>
					);
				} else if (group?.glyph) {
					mark = <GlyphMark glyph={group.glyph} />;
				}
				return (
					<button
						aria-label={marker.label}
						aria-pressed={active}
						className="moco-pin"
						data-cat={marker.cat}
						data-hit={
							focus !== undefined && marker.g === focus ? "" : undefined
						}
						data-label={marker.label}
						key={marker.id}
						onClick={() => onSelect?.(active ? undefined : marker.id)}
						style={
							{
								"--pin-fill": look.color,
								color: look.ink,
								left: marker.x * UNIT,
								top: marker.y * UNIT,
							} as CSSProperties
						}
						tabIndex={active ? 0 : -1}
						type="button"
					>
						{mark}
					</button>
				);
			})}

			{selected && popup ? (
				<div
					className={cn("moco-map-pop", popupClassName)}
					style={{ left: selected.x * UNIT, top: selected.y * UNIT }}
				>
					{popup}
				</div>
			) : null}
		</div>
	);
}
