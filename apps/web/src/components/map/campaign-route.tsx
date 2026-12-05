"use client";

import { cn } from "@mocodb/ui/lib/utils";
import type { CSSProperties } from "react";

import type { AtlasCampaign, AtlasCampaignStop } from "@/lib/map/model";

import { PanZoomFrame } from "./pan-zoom-frame";

const ROUTE_PAD = 24;

const shapeOf = (url: string): CSSProperties => ({
	maskImage: `url("${url}")`,
	maskRepeat: "no-repeat",
	maskSize: "100% 100%",
	WebkitMaskImage: `url("${url}")`,
	WebkitMaskRepeat: "no-repeat",
	WebkitMaskSize: "100% 100%",
});

/** The box the route is drawn in, in the campaign layout's own units. */
export function routeBox(campaign: AtlasCampaign) {
	const { stops } = campaign;
	const minX = Math.min(...stops.map((s) => s.x)) - ROUTE_PAD;
	const minY = Math.min(...stops.map((s) => s.y)) - ROUTE_PAD;
	return {
		height: Math.max(...stops.map((s) => s.y + s.height)) + ROUTE_PAD - minY,
		minX,
		minY,
		width: Math.max(...stops.map((s) => s.x + s.width)) + ROUTE_PAD - minX,
	};
}

/**
 * One area on the route, grey like the game's own map: the ground shape, and
 * over it the area's map art turned grey. The area on screen glows cyan.
 */
function StopGround({
	active,
	stop,
}: {
	active: boolean;
	stop: AtlasCampaignStop;
}) {
	const shape = shapeOf(stop.area.thumbUrl);
	return (
		<>
			<span
				aria-hidden="true"
				className="absolute inset-0 translate-y-[3%] bg-moco-night/40"
				style={shape}
			/>
			<span
				aria-hidden="true"
				className={cn(
					"absolute inset-0 transition-colors group-hover:bg-moco-purple group-focus-visible:bg-moco-purple motion-reduce:transition-none",
					active ? "bg-moco-cyan" : "bg-[#757575]/80"
				)}
				style={shape}
			/>
			{/* biome-ignore lint/performance/noImgElement: map art comes from the game API at its own size */}
			<img
				alt=""
				className={cn(
					"absolute inset-0 size-full opacity-80 brightness-0 invert-[0.46] transition-opacity group-hover:opacity-40 group-focus-visible:opacity-40 motion-reduce:transition-none",
					active && "opacity-20"
				)}
				decoding="async"
				draggable={false}
				height={stop.height}
				src={stop.artUrl}
				width={stop.width}
			/>
		</>
	);
}

/**
 * The drawing of a campaign: every area where the campaign layout puts it,
 * with the paths between them. Fills its box; `onPick` opens an area.
 */
export function RouteDrawing({
	campaign,
	current,
	labels = true,
	onPick,
}: {
	campaign: AtlasCampaign;
	current?: string;
	/** Area names on the drawing; off for a small preview. */
	labels?: boolean;
	onPick?: (slug: string) => void;
}) {
	const { minX, minY, width, height } = routeBox(campaign);
	const centre = new Map(
		campaign.stops.map((s) => [
			s.area.slug,
			{ x: s.x - minX + s.width / 2, y: s.y - minY + s.height / 2 },
		])
	);
	return (
		<div className="absolute inset-0">
			<svg
				aria-hidden="true"
				className="absolute inset-0 size-full"
				preserveAspectRatio="none"
				viewBox={`0 0 ${width} ${height}`}
			>
				{campaign.links.map(([from, to]) => {
					const a = centre.get(from);
					const b = centre.get(to);
					return a && b ? (
						<line
							key={`${from}-${to}`}
							stroke="var(--moco-cyan)"
							strokeDasharray="8 7"
							strokeLinecap="round"
							strokeWidth={3}
							vectorEffect="non-scaling-stroke"
							x1={a.x}
							x2={b.x}
							y1={a.y}
							y2={b.y}
						/>
					) : null;
				})}
			</svg>
			{campaign.stops.map((stop) => {
				const active = stop.area.slug === current;
				const style = {
					height: `${(stop.height / height) * 100}%`,
					left: `${((stop.x - minX) / width) * 100}%`,
					top: `${((stop.y - minY) / height) * 100}%`,
					width: `${(stop.width / width) * 100}%`,
				};
				const inner = (
					<>
						<StopGround active={active} stop={stop} />
						{/* Keeps its size on screen at any zoom, like the pins. */}
						<span className="pointer-events-none absolute inset-x-[-50vw] top-1/2 flex -translate-y-1/2 flex-col items-center gap-1 text-center [scale:var(--inv,1)]">
							<span
								className={cn(
									"flex size-7 items-center justify-center rounded-full font-black font-heading text-xs shadow-[0_2px_0_rgb(29_5_42/45%)]",
									active
										? "bg-moco-yellow text-moco-plum"
										: "bg-white text-moco-plum"
								)}
							>
								{stop.code}
							</span>
							{labels ? (
								<span className="rounded-md bg-moco-night/80 px-1.5 py-0.5 font-black font-heading text-white text-xs uppercase leading-tight tracking-wide">
									{stop.area.name}
								</span>
							) : null}
						</span>
					</>
				);
				return onPick ? (
					<button
						aria-current={active ? "true" : undefined}
						aria-label={`${stop.code}. ${stop.area.name}`}
						className="group absolute outline-none"
						key={stop.area.slug}
						onClick={() => onPick(stop.area.slug)}
						style={style}
						type="button"
					>
						{inner}
					</button>
				) : (
					<span
						aria-hidden="true"
						className="absolute"
						key={stop.area.slug}
						style={style}
					>
						{inner}
					</span>
				);
			})}
		</div>
	);
}

/** The campaign route on the map canvas: drag, zoom and pick an area. */
export function CampaignRoute({
	campaign,
	className,
	current,
	onPick,
}: {
	campaign: AtlasCampaign;
	className?: string;
	current: string;
	onPick: (slug: string) => void;
}) {
	if (campaign.stops.length === 0) {
		return null;
	}
	const { width, height } = routeBox(campaign);
	return (
		<PanZoomFrame
			className={cn("rounded-3xl", className)}
			height={height}
			label={`the ${campaign.name} story route`}
			width={width}
		>
			<RouteDrawing campaign={campaign} current={current} onPick={onPick} />
		</PanZoomFrame>
	);
}
