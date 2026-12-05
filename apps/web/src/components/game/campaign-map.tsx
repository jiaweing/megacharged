import type { CampaignData } from "@mocodb/game-data/entity";
import { Chip } from "@mocodb/ui/components/tag";
import Link from "next/link";

import { PanZoomFrame } from "@/components/map/pan-zoom-frame";
import { apiAsset } from "@/lib/game-api";
import { type EntryLink, mapHref } from "@/lib/map/model";

const PAD = 24;

/**
 * A campaign drawn as one map: every area at its place on the campaign layout,
 * its ground cut from the game's layout mask, and lines for the paths between
 * areas, grey like the game's own map. Drag, scroll, pinch or double tap to
 * move and zoom, as on the area maps. Each area opens on the map. Our own
 * drawing of the game's data.
 */
export function CampaignMap({
	data,
	links,
	onBand = false,
}: {
	data: CampaignData;
	links: Record<string, EntryLink>;
	/** Lighter fill when the map sits on a navy band. */
	onBand?: boolean;
}) {
	const placed = data.areas.filter(
		(p) => links[`${p.area.kind}:${p.area.key}`]
	);
	if (placed.length === 0) {
		return null;
	}
	const minX = Math.min(...placed.map((p) => p.worldX)) - PAD;
	const minY = Math.min(...placed.map((p) => p.worldY)) - PAD;
	const maxX = Math.max(...placed.map((p) => p.worldX + p.width)) + PAD;
	const maxY = Math.max(...placed.map((p) => p.worldY + p.height)) + PAD;
	const width = maxX - minX;
	const height = maxY - minY;

	const box = (p: (typeof placed)[number]) => ({
		height: `${(p.height / height) * 100}%`,
		left: `${((p.worldX - minX) / width) * 100}%`,
		top: `${((p.worldY - minY) / height) * 100}%`,
		width: `${(p.width / width) * 100}%`,
	});
	const centre = new Map(
		placed.map((p) => [
			`${p.area.kind}:${p.area.key}`,
			{ x: p.worldX - minX + p.width / 2, y: p.worldY - minY + p.height / 2 },
		])
	);

	return (
		<div className="flex flex-col gap-4">
			<div
				className={`rounded-3xl ${onBand ? "bg-white/8" : "bg-moco-plum"} shadow-[0_6px_0_var(--surface-lip)]`}
			>
				<PanZoomFrame
					className="h-[24rem] rounded-3xl md:h-[34rem]"
					height={height}
					label="the campaign route"
					width={width}
				>
					<svg
						aria-hidden="true"
						className="absolute inset-0 size-full"
						preserveAspectRatio="none"
						viewBox={`0 0 ${width} ${height}`}
					>
						{data.links.map(({ from, to }) => {
							const a = centre.get(`${from.kind}:${from.key}`);
							const b = centre.get(`${to.kind}:${to.key}`);
							if (!(a && b)) {
								return null;
							}
							return (
								<line
									key={`${from.key}-${to.key}`}
									stroke="#00bcfe"
									strokeDasharray="8 7"
									strokeLinecap="round"
									strokeWidth={3}
									vectorEffect="non-scaling-stroke"
									x1={a.x}
									x2={b.x}
									y1={a.y}
									y2={b.y}
								/>
							);
						})}
					</svg>
					{placed.map((p) => {
						const link = links[`${p.area.kind}:${p.area.key}`];
						if (!link) {
							return null;
						}
						const url = apiAsset(`/api/maps/${link.kind}/${link.slug}.png`);
						const mask = {
							maskImage: `url("${url}")`,
							maskSize: "100% 100%",
							WebkitMaskImage: `url("${url}")`,
							WebkitMaskSize: "100% 100%",
						} as const;
						return (
							<Link
								className="group absolute outline-none"
								draggable={false}
								href={mapHref(link.slug)}
								key={p.area.key}
								style={box(p)}
							>
								<span
									aria-hidden="true"
									className="absolute inset-0 translate-y-[3%] bg-moco-night/40"
									style={mask}
								/>
								<span
									aria-hidden="true"
									className="absolute inset-0 bg-[#757575]/80 transition-colors group-hover:bg-moco-purple group-focus-visible:bg-moco-purple"
									style={mask}
								/>
								<span className="pointer-events-none absolute inset-x-[-50vw] top-1/2 flex -translate-y-1/2 flex-col items-center gap-1 text-center [scale:var(--inv,1)]">
									<Chip className="bg-moco-orange">{p.code}</Chip>
									<span className="rounded-md bg-moco-night/80 px-1.5 py-0.5 font-black font-heading text-white text-xs uppercase leading-tight tracking-wide">
										{link.name}
									</span>
								</span>
							</Link>
						);
					})}
				</PanZoomFrame>
			</div>
			{/* On a narrow screen the names would overlap on the drawing, so they are listed. */}
			<ol className="grid gap-2 sm:grid-cols-2 lg:hidden">
				{[...placed]
					.sort((a, b) => a.code - b.code)
					.map((p) => {
						const link = links[`${p.area.kind}:${p.area.key}`];
						return link ? (
							<li key={p.area.key}>
								<Link
									className={`flex items-center gap-3 rounded-xl px-3 py-2.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/60 ${onBand ? "bg-white/10 text-white" : "bg-muted text-foreground"}`}
									href={mapHref(link.slug)}
								>
									<Chip className="bg-moco-orange">{p.code}</Chip>
									<span className="min-w-0 break-words font-black font-heading text-sm uppercase leading-tight tracking-tight">
										{link.name}
									</span>
								</Link>
							</li>
						) : null;
					})}
			</ol>
		</div>
	);
}
