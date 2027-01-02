import type { ReactNode, Ref } from "react";

import type {
	Category,
	Ground,
	StageGroup,
	StageMarker,
	StagePlace,
	StageZone,
	ViewState,
} from "@/lib/map/model";

/** Furthest zoom, as a share of the zoom that fits the area. */
export const MIN_FIT = 0.55;
export const DRAG_START_PX = 5;
export const FLY_MS = 340;
export const WHEEL_SETTLE_MS = 180;
/**
 * While the map moves, the layer of pins, counts and names scales with it as
 * one picture: no restyle, no layout and no React render, so a pan, pinch,
 * wheel or flight only changes one transform. The layer is laid out again for
 * the new zoom (pin size `--inv`, detail `data-lod`, the zoom level of the
 * marks and names) once the map has rested PIN_SIZE_REST_MS, at the end of a
 * flight (or ahead of it: ./stage-fit.ts landsFirst), as soon as the picture
 * has grown or shrunk by PIN_SIZE_DRIFT since the last layout, or when a long
 * drag takes the screen past the box the pins are drawn in (./stage-fit.ts
 * drawBox). Each layout restyles every drawn pin (about 35 ms for a story map
 * on a desktop CPU, four times that on a mid phone), which used to run every
 * 90 ms of a pinch. A uniformly scaled layout that had no overlaps has none
 * while it scales, so nothing covers anything in between.
 */
export const PIN_SIZE_REST_MS = 120;
export const PIN_SIZE_DRIFT = 1.5;
export const KEY_PAN_PX = 80;
export const KEY_ZOOM = 1.4;
/** A fit on a few markers never zooms closer than this many pixels per tile. */
export const FIT_MAX_TILE_PX = 22;
export const FIT_MIN_TILES = 14;
export const REVEAL_TILE_PX = 9;
export const WHEEL_STEP = 0.0016;
export const PINCH_STEP = 0.012;
/** Two taps within this time and distance zoom in, by DOUBLE_TAP_ZOOM. */
export const DOUBLE_TAP_MS = 320;
export const DOUBLE_TAP_PX = 28;
export const DOUBLE_TAP_ZOOM = 2;

export interface Transform {
	s: number;
	tx: number;
	ty: number;
}

export interface Insets {
	bottom: number;
	left: number;
	right: number;
	top: number;
}

export interface Gesture {
	/** True once the pointer has travelled far enough to count as a drag. */
	moved: boolean;
	/** Distance between two fingers at the last move or touch down, 0 with one finger. */
	pinch: number;
	/** Middle of the two fingers then, on the canvas: a pinch that slides pans the map. */
	pinchX?: number;
	pinchY?: number;
	startX: number;
	startY: number;
	/** Time and place of the last tap that was not a drag, for double taps. */
	tapAt?: number;
	tapX?: number;
	tapY?: number;
}

export const NO_INSETS: Insets = { bottom: 0, left: 0, right: 0, top: 0 };

export interface StageHandle {
	/** Fit the whole area, or just the given markers, on screen. */
	fit: (ids?: string[]) => void;
	/**
	 * Fly to markers: one marker is brought into view with `room` kept clear
	 * around it (its card), several are framed together. For the one-screen
	 * shell: picking a record flies the map to its markers
	 * (markersOfRecord in lib/map/record-markers.ts finds them).
	 */
	flyTo: (ids: string[], room?: Partial<Insets>) => void;
	/** Bring one marker into view, with room above it for its card. */
	reveal: (id: string, room?: Partial<Insets>) => void;
	view: () => ViewState | undefined;
	zoomBy: (factor: number) => void;
}

export const easeOut = (t: number): number => 1 - (1 - t) ** 3;

export const reducedMotion = (): boolean =>
	window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export interface MapStageProps {
	/** A drawing in the moving layer, sized to the whole area (use percentages). */
	children?: ReactNode;
	className?: string;
	/** Group id to pick out; every other pin steps back. */
	focus?: string;
	/** Ids of markers the reader marked found: drawn stepped back, with a tick. */
	found?: ReadonlySet<string>;
	ground: Ground;
	/**
	 * The panel's "Group nearby" switch: close pins share a count bubble or a
	 * stack by the rules of the type table (lib/map/marker-types.ts). Off,
	 * every pin stands on its own; real piles keep their "+N" list.
	 */
	grouped?: boolean;
	groups: StageGroup[];
	/** Area height in tiles. */
	height: number;
	hidden?: readonly Category[];
	initialView?: ViewState;
	/** Screen space covered by panels, kept clear when fitting. */
	insets?: Insets;
	/** What a marker is, as its card names it, for the list of a pile. */
	kindOf?: (marker: StageMarker) => string;
	label: string;
	markers: StageMarker[];
	/** Every pin's name where it has room; off, only the picked pin's name. */
	names?: boolean;
	/** Opens the map of a story map's area (its name plate). */
	onOpenPlace?: (param: string) => void;
	onSelect?: (id: string | undefined) => void;
	onViewChange?: (view: ViewState) => void;
	/** Areas of a story map, each named by a plate placed with the other names. */
	places?: StagePlace[];
	/** Card of the picked marker, drawn standing on its pin. */
	popup?: ReactNode;
	/** Classes of the card's holder, to hide it where the card is shown elsewhere. */
	popupClassName?: string;
	ref?: Ref<StageHandle>;
	selectedId?: string;
	/** "ctrl" leaves the plain wheel to the page, for maps inside an article. */
	wheel?: "always" | "ctrl";
	/** Area width in tiles. */
	width: number;
	/** Shapes of the zone markers (markers with `z`), drawn under the pins. */
	zones?: StageZone[];
}
