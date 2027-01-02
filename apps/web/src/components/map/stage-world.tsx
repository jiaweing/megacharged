import { cn } from "@mocodb/ui/lib/utils";
import {
	type CSSProperties,
	type ReactNode,
	type Ref,
	useCallback,
	useDeferredValue,
	useId,
	useMemo,
	useState,
} from "react";

import type { Mark } from "@/lib/map/marks";
import type {
	Category,
	Ground,
	StageGroup,
	StageMarker,
	StagePlace,
	StageZone,
} from "@/lib/map/model";
import { UNIT } from "@/lib/map/zoom-level";

import { CATEGORY_STYLE } from "./category-style";
import { GroundPicture, GroundViewContext } from "./ground-picture";
import { PileList } from "./pile-list";
import { inBox, type TileBox } from "./stage-fit";
import { PinLabels } from "./stage-labels";
import { CountMark, PinMark } from "./stage-marks";
import { StoryAreas } from "./story-areas";
import { StoryPlates } from "./story-plates";
import { useMapLayout } from "./use-map-layout";
import { ZoneLayer } from "./zone-layer";

export interface StageWorldProps {
	children?: ReactNode;
	focus?: string;
	found?: ReadonlySet<string>;
	ground: Ground;
	/** The panel's "Group nearby" switch. */
	grouped: boolean;
	groups: StageGroup[];
	hidden?: readonly Category[];
	/** What a marker is, as its card names it, for the list of a pile. */
	kindOf?: (marker: StageMarker) => string;
	/** Zoom level (lib/map/zoom-level.ts). */
	level: number;
	markers: StageMarker[];
	/** The panel's "Pin names" switch. */
	names: boolean;
	/** Zooms in on these markers until they stand apart. */
	onCluster?: (ids: string[]) => void;
	/** Opens the map of a story map's area. */
	onOpenPlace?: (param: string) => void;
	/** Brings a marker into view (a pile's badge took the keyboard focus). */
	onReveal?: (id: string) => void;
	onSelect?: (id: string | undefined) => void;
	/** Areas of a story map, each with its name plate. */
	places?: StagePlace[];
	popup?: ReactNode;
	popupClassName?: string;
	ref: Ref<HTMLDivElement>;
	selectedId?: string;
	/**
	 * Box in tiles to draw pins, counts and pin names in (./stage-fit.ts
	 * drawBox: the screen and one screen more each side); undefined, all.
	 * The marks and names are still worked out for the whole area.
	 */
	view?: TileBox;
	worldH: number;
	worldW: number;
	zones: StageZone[];
}

/**
 * The moving layer of the map: ground, story map areas, zones, pins, counts,
 * names and the card of the picked pin. What is drawn and where the names go is worked out per
 * zoom level (./use-map-layout.ts), so a pan or pinch never relays it out.
 */
export function StageWorld({
	children,
	focus,
	found,
	ground,
	grouped,
	groups,
	hidden,
	kindOf,
	level,
	markers,
	names,
	onCluster,
	onOpenPlace,
	onReveal,
	onSelect,
	places,
	popup,
	popupClassName,
	ref,
	selectedId,
	view,
	worldH,
	worldW,
	zones,
}: StageWorldProps) {
	// The pick shows at once (its card, its patch, its zone); what it moves on
	// the map, every mark and name, is worked out right after, so a tap never
	// waits for it.
	const layout = useMapLayout({
		focus: useDeferredValue(focus),
		grouped,
		groups,
		hidden,
		level,
		markers,
		names,
		places,
		selectedId: useDeferredValue(selectedId),
		zones,
	});
	const { byGroup, byId, labels, marks } = layout;
	const listId = useId();
	const [openPile, setOpenPile] = useState<string | undefined>();
	const closePile = useCallback(() => setOpenPile(undefined), []);
	const revealPile = useCallback(
		(mark: Mark) => onReveal?.(mark.lead),
		[onReveal]
	);
	// The badge shows its list as open at once; the list, a whole drawer on a
	// phone, is drawn right after, so the tap never waits for it. It closes at once.
	const listed = useDeferredValue(openPile);
	const pile =
		openPile === listed
			? marks.find((mark) => mark.kind === "pile" && mark.id === openPile)
			: undefined;

	// The same function while a list opens and closes, so only its own badge is drawn again.
	const onCount = useCallback(
		(mark: Mark) => {
			if (mark.kind === "pile") {
				setOpenPile((open) => (open === mark.id ? undefined : mark.id));
			} else {
				onCluster?.(mark.ids);
			}
		},
		[onCluster]
	);

	const groundView = useMemo(
		() => ({ level, worldH, worldW }),
		[level, worldH, worldW]
	);
	const selected = markers.find((marker) => marker.id === selectedId);
	const patches = layout.spots.filter(
		(marker) =>
			marker.bounds &&
			(marker.id === selectedId || (focus !== undefined && marker.g === focus))
	);

	const drawn: ReactNode[] = [];
	for (const mark of marks) {
		if (!(inBox(view, mark.x, mark.y) || mark.picked || mark.id === openPile)) {
			continue;
		}
		if (mark.kind !== "bubble") {
			const marker = byId.get(mark.lead);
			if (!marker) {
				continue;
			}
			drawn.push(
				<PinMark
					done={found?.has(marker.id) ?? false}
					group={byGroup.get(marker.g)}
					hit={focus !== undefined && marker.g === focus}
					// Keyed by its marker, so a pin that turns from a stack into a pin stays the same element.
					key={mark.lead}
					mark={mark}
					marker={marker}
					named={labels.pins.has(marker.id)}
					onSelect={onSelect}
				/>
			);
		}
		if (mark.kind !== "pin") {
			drawn.push(
				<CountMark
					group={byGroup.get(byId.get(mark.lead)?.g ?? "")}
					key={`${mark.id}#count`}
					listId={listId}
					mark={mark}
					onFocusPile={revealPile}
					onOpen={onCount}
					open={openPile === mark.id}
				/>
			);
		}
	}

	return (
		<div
			className="moco-map-world"
			ref={ref}
			style={{ height: worldH, width: worldW }}
		>
			<GroundViewContext value={groundView}>
				<GroundPicture
					ground={ground}
					style={{ height: worldH, left: 0, top: 0, width: worldW }}
				/>

				{children}
			</GroundViewContext>

			<ZoneLayer
				drawn={layout.shapes}
				focus={focus}
				onSelect={onSelect}
				selectedId={selectedId}
				spots={labels.zones}
				worldH={worldH}
				worldW={worldW}
			/>

			{/* Over the zones' shapes: an area's edge is the outer boundary. */}
			<StoryAreas
				level={level}
				places={places}
				worldH={worldH}
				worldW={worldW}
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

			<div className="moco-marks">{drawn}</div>

			<PinLabels byId={byId} placed={labels.pins} view={view} />

			{places ? (
				<StoryPlates
					onOpen={onOpenPlace}
					placed={labels.places}
					places={places}
				/>
			) : null}

			{pile ? (
				<PileList
					byGroup={byGroup}
					byId={byId}
					id={listId}
					kindOf={kindOf}
					mark={pile}
					onClose={closePile}
					onSelect={onSelect}
				/>
			) : null}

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
