"use client";

import type { AreaMap, MapMarker, MarkerLayer } from "@mocodb/game-data/entity";
import { MARKER_LAYERS } from "@mocodb/game-data/entity";
import type { EntityKind } from "@mocodb/game-data/kinds";
import { cn } from "@mocodb/ui/lib/utils";
import { MinusIcon, PlusIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { entityHref, showStat } from "@/lib/kind-style";

export interface MarkerLink {
	kind: EntityKind;
	name: string;
	slug: string;
}

/** Fill and label colour of each marker layer. */
const LAYER_COLOR: Record<MarkerLayer, { dot: string; chip: string }> = {
	boss: { chip: "bg-moco-orange text-white", dot: "#ff4301" },
	campaignBoss: { chip: "bg-moco-amber text-moco-navy", dot: "#fdaa17" },
	chaosFog: { chip: "bg-[#e0218a] text-white", dot: "#e0218a" },
	event: { chip: "bg-[#ff2d55] text-white", dot: "#ff2d55" },
	monster: { chip: "bg-moco-violet text-white", dot: "#b566ff" },
	poi: { chip: "bg-moco-mint text-moco-navy", dot: "#98f7e3" },
};

const ZOOMS = [1, 1.5, 2, 3] as const;

const markerStyle = (marker: MapMarker, map: AreaMap) => ({
	left: `${(marker.x / map.width) * 100}%`,
	top: `${(marker.y / map.height) * 100}%`,
});

const boundsStyle = (marker: MapMarker, map: AreaMap) => {
	const b = marker.bounds;
	if (!b) {
		return;
	}
	return {
		height: `${((b.maxY - b.minY + 1) / map.height) * 100}%`,
		left: `${(b.minX / map.width) * 100}%`,
		top: `${(b.minY / map.height) * 100}%`,
		width: `${((b.maxX - b.minX + 1) / map.width) * 100}%`,
	};
};

export function MapView({
	map,
	imageUrl,
	links,
	focusKey,
	initialMarker,
	title,
}: {
	map: AreaMap;
	imageUrl: string;
	links: Record<string, MarkerLink>;
	/** Highlight the markers of this entity, for a monster or boss page. */
	focusKey?: string;
	initialMarker?: string;
	title: string;
}) {
	const counts = useMemo(() => {
		const out = {} as Record<MarkerLayer, number>;
		for (const layer of MARKER_LAYERS) {
			out[layer] = 0;
		}
		for (const marker of map.markers) {
			out[marker.layer] += 1;
		}
		return out;
	}, [map.markers]);

	const present = MARKER_LAYERS.filter((layer) => counts[layer] > 0);
	const [hidden, setHidden] = useState<Set<MarkerLayer>>(new Set());
	const [zoom, setZoom] = useState<number>(ZOOMS[0]);
	const [selectedId, setSelectedId] = useState<string | undefined>(
		initialMarker
	);

	const selected = map.markers.find((m) => m.id === selectedId);
	const visible = map.markers.filter((m) => !hidden.has(m.layer));
	const zoomIndex = ZOOMS.indexOf(zoom as (typeof ZOOMS)[number]);

	const toggle = (layer: MarkerLayer) => {
		setHidden((current) => {
			const next = new Set(current);
			if (next.has(layer)) {
				next.delete(layer);
			} else {
				next.add(layer);
			}
			return next;
		});
	};

	const mask = {
		maskImage: `url("${imageUrl}")`,
		maskRepeat: "no-repeat",
		maskSize: "100% 100%",
		WebkitMaskImage: `url("${imageUrl}")`,
		WebkitMaskRepeat: "no-repeat",
		WebkitMaskSize: "100% 100%",
	} as const;

	const selectedLink = selected?.ref
		? links[`${selected.ref.kind}:${selected.ref.key}`]
		: undefined;

	return (
		<div className="grid gap-5 lg:grid-cols-[1fr_20rem]">
			<div className="flex min-w-0 flex-col gap-3">
				<div className="flex flex-wrap items-center gap-2">
					{present.map((layer) => {
						const off = hidden.has(layer);
						return (
							<button
								aria-pressed={!off}
								className={cn(
									"inline-flex h-8 items-center gap-2 rounded-lg px-3 font-black font-heading text-xs uppercase tracking-wide outline-none transition-[opacity,translate] focus-visible:ring-3 focus-visible:ring-ring/60 active:translate-y-px",
									off
										? "bg-muted text-muted-foreground opacity-70"
										: LAYER_COLOR[layer].chip
								)}
								key={layer}
								onClick={() => toggle(layer)}
								type="button"
							>
								<span
									aria-hidden="true"
									className={cn(
										"size-2.5 rotate-45 rounded-[2px]",
										off ? "bg-current" : "bg-white/90"
									)}
								/>
								{map.legend[layer]}
								<span className="opacity-75">{counts[layer]}</span>
							</button>
						);
					})}
					<div className="ml-auto flex items-center gap-1.5">
						<button
							aria-label="Zoom out"
							className="flex size-8 items-center justify-center rounded-lg bg-secondary text-secondary-foreground shadow-[0_3px_0_var(--secondary-lip)] outline-none active:translate-y-0.5 active:shadow-none disabled:opacity-40"
							disabled={zoomIndex <= 0}
							onClick={() => setZoom(ZOOMS[Math.max(0, zoomIndex - 1)] ?? 1)}
							type="button"
						>
							<MinusIcon className="size-4 stroke-3" />
						</button>
						<span className="w-10 text-center font-black font-heading text-heading text-sm tabular-nums">
							{zoom}x
						</span>
						<button
							aria-label="Zoom in"
							className="flex size-8 items-center justify-center rounded-lg bg-secondary text-secondary-foreground shadow-[0_3px_0_var(--secondary-lip)] outline-none active:translate-y-0.5 active:shadow-none disabled:opacity-40"
							disabled={zoomIndex >= ZOOMS.length - 1}
							onClick={() =>
								setZoom(ZOOMS[Math.min(ZOOMS.length - 1, zoomIndex + 1)] ?? 1)
							}
							type="button"
						>
							<PlusIcon className="size-4 stroke-3" />
						</button>
					</div>
				</div>

				<div className="overflow-auto rounded-3xl bg-moco-navy shadow-[0_6px_0_var(--surface-lip)] [scrollbar-color:var(--moco-violet)_transparent]">
					<div
						className="relative"
						style={{
							aspectRatio: `${map.width} / ${map.height}`,
							width: `${zoom * 100}%`,
						}}
					>
						{/* Our own drawing of the walkable ground, cut from the game's layout mask. */}
						<div
							aria-hidden="true"
							className="absolute inset-[4%] translate-y-[0.6%] bg-moco-black"
							style={mask}
						/>
						<div
							aria-hidden="true"
							className="absolute inset-[4%] bg-[#2a1ab8] bg-[linear-gradient(rgb(255_255_255/7%)_1px,transparent_1px),linear-gradient(90deg,rgb(255_255_255/7%)_1px,transparent_1px)] bg-size-[2.5%_2.5%]"
							style={mask}
						/>
						<div
							aria-label={`Map of ${title}`}
							className="absolute inset-[4%]"
							role="img"
						>
							{visible.map((marker) => {
								const zone = boundsStyle(marker, map);
								const focused =
									focusKey !== undefined && marker.ref?.key === focusKey;
								if (!(zone && (focused || marker.id === selectedId))) {
									return null;
								}
								return (
									<span
										aria-hidden="true"
										className="absolute rounded-[3px] opacity-35"
										key={`zone-${marker.id}`}
										style={{
											...zone,
											background: LAYER_COLOR[marker.layer].dot,
										}}
									/>
								);
							})}
							{visible.map((marker) => {
								const focused =
									focusKey !== undefined && marker.ref?.key === focusKey;
								const dim = focusKey !== undefined && !focused;
								const active = marker.id === selectedId;
								return (
									<button
										aria-label={`${marker.label}, ${map.legend[marker.layer]}`}
										aria-pressed={active}
										className={cn(
											"absolute -translate-x-1/2 -translate-y-1/2 rotate-45 rounded-[22%] outline-none transition-transform hover:scale-150 focus-visible:scale-150",
											focused || active
												? "z-10 size-3.5 ring-2 ring-white md:size-4"
												: "size-2 md:size-2.5",
											dim && "opacity-40",
											active && "scale-150"
										)}
										key={marker.id}
										onClick={() =>
											setSelectedId(active ? undefined : marker.id)
										}
										style={{
											...markerStyle(marker, map),
											background: LAYER_COLOR[marker.layer].dot,
										}}
										title={marker.label}
										type="button"
									/>
								);
							})}
						</div>
					</div>
				</div>
			</div>

			<aside className="flex flex-col gap-3">
				{selected ? (
					<div className="moco-bubble rounded-2xl" data-tone="violet">
						<div className="flex items-start justify-between gap-3">
							<div>
								<p className="font-black font-heading text-white/70 text-xs uppercase tracking-wider">
									{map.legend[selected.layer]}
								</p>
								<p className="font-black font-heading text-2xl uppercase leading-none tracking-tight">
									{selectedLink ? (
										<Link
											className="underline decoration-3 decoration-moco-mint underline-offset-4 hover:text-moco-mint"
											href={entityHref(selectedLink.kind, selectedLink.slug)}
										>
											{selected.label}
										</Link>
									) : (
										selected.label
									)}
								</p>
							</div>
							<button
								aria-label="Close"
								className="rounded-lg p-1 text-white/80 hover:bg-white/15 hover:text-white"
								onClick={() => setSelectedId(undefined)}
								type="button"
							>
								<XIcon className="size-4 stroke-3" />
							</button>
						</div>
						{selected.zone ? (
							<p className="mt-2 break-all font-semibold text-sm text-white/80">
								Zone {selected.zone}
							</p>
						) : null}
						{selected.stats.length > 0 ? (
							<dl className="mt-3 grid gap-1.5">
								{selected.stats.map((stat) => {
									const shown = showStat(stat);
									return (
										<div
											className="flex items-baseline justify-between gap-3 rounded-lg bg-white/12 px-3 py-1.5"
											key={`${stat.source}-${stat.label}`}
										>
											<dt className="font-semibold text-white/80 text-xs">
												{shown.label}
											</dt>
											<dd className="font-black font-heading text-sm tabular-nums">
												{shown.value}
											</dd>
										</div>
									);
								})}
							</dl>
						) : null}
					</div>
				) : (
					<div className="rounded-2xl bg-muted p-5">
						<p className="font-black font-heading text-heading text-lg uppercase leading-tight">
							Tap a marker
						</p>
						<p className="mt-1 font-medium text-muted-foreground text-sm">
							Each diamond is a spawn or a landmark. Tap one to see what turns
							up there and how often.
						</p>
					</div>
				)}
				<p className="font-medium text-muted-foreground text-xs">
					{map.markers.length} markers on a {map.width} by {map.height} tile
					area. Ground shape and positions come from the game&apos;s map data,
					drawn by mocodb.
				</p>
			</aside>
		</div>
	);
}
