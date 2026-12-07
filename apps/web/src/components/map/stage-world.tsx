import { cn } from "@mocodb/ui/lib/utils";
import { type CSSProperties, type ReactNode, type Ref, useMemo } from "react";

import {
	type Cluster,
	type ClusterPoint,
	clusterMarkers,
	clusterRadius,
	foldIntoLeads,
} from "@/lib/map/cluster";
import {
	CATEGORIES,
	type Category,
	type Ground,
	type StageGroup,
	type StageMarker,
	type StageZone,
} from "@/lib/map/model";
import type { LabelObstacle } from "@/lib/map/zone-labels";

import { CATEGORY_STYLE, GlyphMark, markerHooks } from "./category-style";
import { UNIT } from "./stage-model";
import { ZoneLayer } from "./zone-layer";

/**
 * Bosses are few and are what people look for, so they never hide in a bubble:
 * a boss keeps its pin, and the spawns around it fold into a badge on it.
 */
const LEADS = new Set<Category>(["boss", "campaignBoss"]);

/** The colour ring of a bubble: one arc per category, sized by its share. */
const ringOf = (cluster: Cluster): string => {
	const stops: string[] = [];
	let from = 0;
	for (const cat of CATEGORIES) {
		const count = cluster.cats[cat];
		if (count) {
			const to = from + (count / cluster.ids.length) * 100;
			stops.push(`${CATEGORY_STYLE[cat].color} ${from}% ${to}%`);
			from = to;
		}
	}
	return `conic-gradient(${stops.join(", ")})`;
};

const countText = (count: number): string =>
	count >= 1000
		? `${(count / 1000).toFixed(count >= 10_000 ? 0 : 1)}k`
		: `${count}`;

/** The pin picture at 96 px, with the 256 px cut for sharp phone screens. */
const sizesOf = (url: string): string | undefined =>
	url.includes("/96.webp")
		? `${url} 96w, ${url.replace("/96.webp", "/256.webp")} 256w`
		: undefined;

/** The moving layer of the map: ground, zones, pins, count bubbles and the card of the picked pin. */
export function StageWorld({
	children,
	focus,
	found,
	ground,
	groups,
	hidden,
	loose,
	markers,
	onCluster,
	onSelect,
	popup,
	popupClassName,
	ref,
	selectedId,
	worldH,
	worldW,
	zoneLevel,
	zones,
	zoomStep,
}: {
	children?: ReactNode;
	focus?: string;
	found?: ReadonlySet<string>;
	ground: Ground;
	groups: StageGroup[];
	hidden?: readonly Category[];
	/** Categories that keep one pin per marker at every zoom. */
	loose?: readonly Category[];
	markers: StageMarker[];
	onCluster?: (ids: string[]) => void;
	onSelect?: (id: string | undefined) => void;
	popup?: ReactNode;
	popupClassName?: string;
	ref: Ref<HTMLDivElement>;
	selectedId?: string;
	worldH: number;
	worldW: number;
	/** Zoom level of the zone outlines (lib/map/zone-render.ts). */
	zoneLevel: number;
	zones: StageZone[];
	zoomStep: number;
}) {
	// Zones are shapes in their own layer, never pins or bubbles.
	const { areas, spots } = useMemo(() => {
		const off = new Set(hidden);
		return {
			areas: markers.filter(
				(marker) => marker.z !== undefined && !off.has(marker.cat)
			),
			spots: markers.filter((marker) => marker.z === undefined),
		};
	}, [hidden, markers]);

	// Counts follow the filters: hidden, picked and highlighted markers stay out.
	const { clusters, inside } = useMemo(() => {
		const off = new Set(hidden);
		const points: ClusterPoint[] = spots.filter(
			(marker) =>
				!off.has(marker.cat) &&
				marker.id !== selectedId &&
				(focus === undefined || marker.g !== focus)
		);
		const radius = clusterRadius(zoomStep);
		const apart = new Set(loose);
		const leads = points.filter((point) => LEADS.has(point.cat));
		const rest = points.filter(
			(point) => !(LEADS.has(point.cat) || apart.has(point.cat))
		);
		// Only what would hide under a boss pin folds into its badge.
		return foldIntoLeads(
			clusterMarkers(rest, radius),
			rest,
			leads,
			radius * 0.55
		);
	}, [focus, hidden, loose, spots, selectedId, zoomStep]);

	// What the zone names must not hide under: every pin and bubble on screen.
	const obstacles = useMemo(() => {
		const off = new Set(hidden);
		const list: LabelObstacle[] = spots.filter(
			(marker) => !(off.has(marker.cat) || inside.has(marker.id))
		);
		// A boss badge sits on its boss pin, which is in the list already.
		for (const cluster of clusters) {
			if (!LEADS.has(cluster.leadCat)) {
				list.push(cluster);
			}
		}
		return list;
	}, [clusters, hidden, inside, spots]);

	const byId = new Map(groups.map((group) => [group.id, group]));
	const selected = markers.find((marker) => marker.id === selectedId);
	const patches = spots.filter(
		(marker) =>
			marker.bounds &&
			(marker.id === selectedId || (focus !== undefined && marker.g === focus))
	);

	const pins = spots.map((marker) => {
		if (inside.has(marker.id)) {
			return null;
		}
		const look = CATEGORY_STYLE[marker.cat];
		const Fallback = look.glyph;
		const group = byId.get(marker.g);
		const active = marker.id === selectedId;
		const done = found?.has(marker.id) ?? false;
		const hooks = group ? markerHooks(group) : {};
		let mark = <Fallback />;
		if (group?.iconUrl) {
			mark = (
				// biome-ignore lint/performance/noImgElement: game icons come from the game API at their final size
				<img
					alt=""
					decoding="async"
					draggable={false}
					height={96}
					loading="lazy"
					sizes="48px"
					src={group.iconUrl}
					srcSet={sizesOf(group.iconUrl)}
					width={96}
				/>
			);
		} else if (group?.glyph) {
			mark = <GlyphMark glyph={group.glyph} />;
		}
		return (
			<button
				aria-label={done ? `${marker.label}, found` : marker.label}
				aria-pressed={active}
				className="moco-pin"
				data-cat={marker.cat}
				data-found={done ? "" : undefined}
				data-hit={focus !== undefined && marker.g === focus ? "" : undefined}
				data-icon={hooks["data-icon"]}
				data-label={marker.label}
				data-marker-type={hooks["data-marker-type"]}
				data-sign={hooks["data-sign"]}
				key={marker.id}
				onClick={() => onSelect?.(active ? undefined : marker.id)}
				style={
					{
						"--pin-fill": look.color,
						left: marker.x * UNIT,
						top: marker.y * UNIT,
					} as CSSProperties
				}
				tabIndex={active ? 0 : -1}
				type="button"
			>
				{mark}
				{done ? <span aria-hidden="true" className="moco-pin-tick" /> : null}
			</button>
		);
	});

	const bubbles = clusters.map((cluster) => {
		const badge = LEADS.has(cluster.leadCat);
		const lead = badge
			? markers.find((marker) => marker.id === cluster.lead)
			: undefined;
		const count = badge ? cluster.ids.length - 1 : cluster.ids.length;
		return (
			<button
				aria-label={`${count} more ${count === 1 ? "marker" : "markers"} here. Zoom in to see them.`}
				className="moco-cluster"
				data-badge={badge ? "" : undefined}
				data-label={badge ? `${count} more here` : `${count} here`}
				key={cluster.id}
				onClick={() => onCluster?.(cluster.ids)}
				style={
					{
						"--ring": ringOf(cluster),
						"--size": `${Math.round(30 + 6 * Math.log10(count))}px`,
						left: (lead?.x ?? cluster.x) * UNIT,
						top: (lead?.y ?? cluster.y) * UNIT,
					} as CSSProperties
				}
				tabIndex={-1}
				type="button"
			>
				{badge ? `+${countText(count)}` : countText(count)}
			</button>
		);
	});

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

			{children}

			<ZoneLayer
				focus={focus}
				level={zoneLevel}
				markers={areas}
				obstacles={obstacles}
				onSelect={onSelect}
				selectedId={selectedId}
				worldH={worldH}
				worldW={worldW}
				zones={zones}
			/>

			{patches.map((marker) => {
				const [minX, minY, maxX, maxY] = marker.bounds ?? [0, 0, 0, 0];
				return (
					<span
						aria-hidden="true"
						className="moco-spawn-patch"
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

			<div className="moco-marks">
				{pins}
				{bubbles}
			</div>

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
