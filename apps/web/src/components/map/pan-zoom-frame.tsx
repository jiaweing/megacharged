"use client";

import { Button } from "@mocodb/ui/components/button";
import { cn } from "@mocodb/ui/lib/utils";
import { MinusIcon, PlusIcon, ScanIcon } from "lucide-react";
import { type ReactNode, type RefObject, useRef } from "react";

import { MapStage, type StageHandle } from "./map-stage";

const ZOOM_STEP = 1.6;

/** Zoom in, zoom out and fit, the same three buttons on every map. */
export function ZoomButtons({
	className,
	size = "icon",
	stage,
}: {
	className?: string;
	size?: "icon" | "icon-sm";
	stage: RefObject<StageHandle | null>;
}) {
	return (
		<div className={cn("flex flex-col gap-2", className)}>
			<Button
				aria-label="Zoom in"
				onClick={() => stage.current?.zoomBy(ZOOM_STEP)}
				size={size}
				title="Zoom in"
				variant="outline"
			>
				<PlusIcon />
			</Button>
			<Button
				aria-label="Zoom out"
				onClick={() => stage.current?.zoomBy(1 / ZOOM_STEP)}
				size={size}
				title="Zoom out"
				variant="outline"
			>
				<MinusIcon />
			</Button>
			<Button
				aria-label="Fit the whole map"
				onClick={() => stage.current?.fit()}
				size={size}
				title="Fit the whole map"
				variant="outline"
			>
				<ScanIcon />
			</Button>
		</div>
	);
}

/**
 * Any drawing on the map canvas: drag to pan, wheel, pinch or double tap to
 * zoom, and the zoom buttons, the same as the area maps. The drawing fills a
 * box of `width` by `height` tiles; place its parts in percentages.
 */
export function PanZoomFrame({
	children,
	className,
	height,
	label,
	width,
}: {
	children: ReactNode;
	className?: string;
	height: number;
	label: string;
	width: number;
}) {
	const stage = useRef<StageHandle | null>(null);
	return (
		<div className={cn("relative overflow-hidden", className)}>
			<MapStage
				className="absolute inset-0"
				ground={{}}
				groups={[]}
				height={height}
				label={label}
				markers={[]}
				ref={stage}
				width={width}
			>
				{children}
			</MapStage>
			<ZoomButtons
				className="absolute top-3 right-3 z-10"
				size="icon-sm"
				stage={stage}
			/>
		</div>
	);
}
