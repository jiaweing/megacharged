"use client";

import { Button, buttonVariants } from "@mocodb/ui/components/button";
import { cn } from "@mocodb/ui/lib/utils";
import { MapIcon, MinusIcon, PlusIcon, ScanIcon } from "lucide-react";
import Link from "next/link";
import { type CSSProperties, useEffect, useRef, useState } from "react";

import {
	CATEGORIES,
	type Category,
	mapHref,
	type Stage,
} from "@/lib/map/model";

import { CATEGORY_STYLE } from "./category-style";
import { MapStage, type StageHandle } from "./map-stage";
import { MarkerCard } from "./marker-card";

const ZOOM_STEP = 1.6;

/**
 * A map inside a database page: the same canvas as the home page, with the
 * entry's own spawns picked out and a button to open it full screen.
 */
export function MapEmbed({
	focus,
	stage,
}: {
	/** Group id of the entry the page is about. */
	focus?: string;
	stage: Stage;
}) {
	const stageRef = useRef<StageHandle | null>(null);
	const [hidden, setHidden] = useState<Category[]>([]);
	const [selectedId, setSelectedId] = useState<string | undefined>(undefined);
	const known = stage.groups.some((group) => group.id === focus)
		? focus
		: undefined;

	const selected = stage.markers.find((marker) => marker.id === selectedId);
	const selectedGroup = selected
		? stage.groups.find((group) => group.id === selected.g)
		: undefined;
	const present = CATEGORIES.filter((cat) =>
		stage.markers.some((marker) => marker.cat === cat)
	);

	// Start on the entry's own spawns. One spawn alone stays in the whole map:
	// zoomed in on it there would be nothing around to place it by.
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs once per shown map
	useEffect(() => {
		const own = stage.markers.filter((m) => m.g === known).map((m) => m.id);
		if (known && own.length > 1) {
			stageRef.current?.fit(own);
		}
	}, []);

	return (
		<div className="grid gap-5 lg:grid-cols-[1fr_20rem]">
			<div className="flex min-w-0 flex-col gap-3">
				<div className="flex flex-wrap items-center gap-2">
					{present.map((cat) => {
						const look = CATEGORY_STYLE[cat];
						const off = hidden.includes(cat);
						return (
							<button
								aria-pressed={!off}
								className={cn(
									"moco-slab inline-flex h-8 items-center gap-2 px-3.5 font-black font-heading text-xs uppercase tracking-wide outline-none transition-[opacity,translate] [--slab-lip:rgb(0_0_0/30%)] focus-visible:ring-3 focus-visible:ring-ring/60 active:translate-y-px",
									off &&
										"text-white/60 [--slab-lip:transparent] [--slab:var(--moco-tab-off)]"
								)}
								key={cat}
								onClick={() =>
									setHidden(
										off
											? hidden.filter((item) => item !== cat)
											: [...hidden, cat]
									)
								}
								style={
									off
										? undefined
										: ({
												"--slab": look.color,
												color: look.ink,
											} as CSSProperties)
								}
								type="button"
							>
								{look.plural}
							</button>
						);
					})}
				</div>

				<div className="relative h-[24rem] overflow-hidden rounded-3xl shadow-[0_4px_0_var(--surface-lip)] md:h-[34rem]">
					<MapStage
						className="absolute inset-0"
						focus={known}
						ground={stage.ground}
						groups={stage.groups}
						height={stage.height}
						hidden={hidden}
						label={stage.name}
						markers={stage.markers}
						onSelect={setSelectedId}
						ref={stageRef}
						selectedId={selectedId}
						width={stage.width}
						zones={stage.zones}
					/>
					<div className="absolute top-3 right-3 flex flex-col gap-2">
						<Button
							aria-label="Zoom in"
							onClick={() => stageRef.current?.zoomBy(ZOOM_STEP)}
							size="icon-sm"
							variant="outline"
						>
							<PlusIcon />
						</Button>
						<Button
							aria-label="Zoom out"
							onClick={() => stageRef.current?.zoomBy(1 / ZOOM_STEP)}
							size="icon-sm"
							variant="outline"
						>
							<MinusIcon />
						</Button>
						<Button
							aria-label="Fit the whole map"
							onClick={() => stageRef.current?.fit()}
							size="icon-sm"
							variant="outline"
						>
							<ScanIcon />
						</Button>
					</div>
					<Link
						className={cn(
							buttonVariants({ variant: "cta" }),
							"absolute bottom-4 left-3"
						)}
						href={mapHref(stage.param, known)}
					>
						<MapIcon data-icon="inline-start" />
						Open the full map
					</Link>
				</div>
			</div>

			<aside className="flex flex-col gap-3">
				{selected ? (
					<MarkerCard
						className="w-full shadow-[0_4px_0_var(--surface-lip)]"
						entryLink={selected.g !== known}
						facts={stage.facts[selected.f] ?? []}
						focused={false}
						group={selectedGroup}
						kindLabel={stage.legend[selected.cat]}
						marker={selected}
						onClose={() => setSelectedId(undefined)}
					/>
				) : (
					<div className="rounded-3xl bg-muted p-5">
						<p className="font-black font-heading text-heading text-lg uppercase leading-tight">
							Tap a marker
						</p>
						<p className="mt-1 font-medium text-muted-foreground text-sm">
							Each pin is a spawn or a landmark. Tap one to see what turns up
							there and how often. Drag to move. Scroll, pinch or double tap to
							zoom.
						</p>
					</div>
				)}
				<p className="font-medium text-muted-foreground text-xs">
					{stage.markers.length}{" "}
					{stage.markers.length === 1 ? "marker" : "markers"} on a {stage.width}{" "}
					by {stage.height} tile area, from the game&apos;s map data.
				</p>
			</aside>
		</div>
	);
}
