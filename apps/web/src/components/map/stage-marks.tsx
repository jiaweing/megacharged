import { type CSSProperties, memo } from "react";

import { bubbleBasePx } from "@/lib/map/mark-size";
import type { Mark } from "@/lib/map/marks";
import type { StageGroup, StageMarker } from "@/lib/map/model";
import { UNIT } from "@/lib/map/zoom-level";

import { CATEGORY_STYLE, GlyphMark, markerHooks } from "./category-style";

/**
 * What the map draws for one mark (lib/map/marks.ts): a pin, a count bubble,
 * or a pin with its "+N" badge (a stack, or a pile that opens its list).
 * Every one of them is the game's own icon, with no disc or ring round it: a
 * bubble is the icon of the marker it grew from, with its count on its corner.
 * Look: packages/ui map.css (.moco-pin, .moco-cluster) and map-labels.css.
 */

const countText = (count: number): string =>
	count >= 1000
		? `${(count / 1000).toFixed(count >= 10_000 ? 0 : 1)}k`
		: `${count}`;

/** The pin picture at 96 px, with the 256 px cut for sharp phone screens. */
const sizesOf = (url: string): string | undefined =>
	url.includes("/96.webp")
		? `${url} 96w, ${url.replace("/96.webp", "/256.webp")} 256w`
		: undefined;

/** The picture of a marker: its own game icon, else its type's sign, else the category's fallback. */
export function MarkerPicture({
	group,
	marker,
}: {
	group?: StageGroup;
	marker: Pick<StageMarker, "cat">;
}) {
	if (group?.iconUrl) {
		return (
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
	}
	if (group?.glyph) {
		return <GlyphMark glyph={group.glyph} />;
	}
	const Fallback = CATEGORY_STYLE[marker.cat].glyph;
	return <Fallback />;
}

interface PinMarkProps {
	done: boolean;
	group?: StageGroup;
	/** In the picked out group. */
	hit: boolean;
	mark: Mark;
	marker: StageMarker;
	/** Its name is on the map. */
	named: boolean;
	onSelect?: (id: string | undefined) => void;
}

function PinMarkView({
	done,
	group,
	hit,
	mark,
	marker,
	named,
	onSelect,
}: PinMarkProps) {
	const active = mark.picked;
	const hooks = group ? markerHooks(group) : {};
	const more = mark.ids.length - 1;
	return (
		<button
			aria-label={done ? `${marker.label}, found` : marker.label}
			aria-pressed={active}
			className="moco-pin"
			data-cat={marker.cat}
			data-found={done ? "" : undefined}
			data-hit={hit ? "" : undefined}
			data-icon={hooks["data-icon"]}
			data-id={mark.id}
			data-label={marker.label}
			data-mark={mark.kind}
			data-marker-type={hooks["data-marker-type"]}
			data-more={more > 0 ? more : undefined}
			data-named={named ? "" : undefined}
			data-sign={hooks["data-sign"]}
			onClick={() => onSelect?.(active ? undefined : marker.id)}
			style={
				{
					"--pin-fill": CATEGORY_STYLE[marker.cat].color,
					left: mark.x * UNIT,
					top: mark.y * UNIT,
				} as CSSProperties
			}
			tabIndex={active ? 0 : -1}
			type="button"
		>
			<MarkerPicture group={group} marker={marker} />
			{done ? <span aria-hidden="true" className="moco-pin-tick" /> : null}
		</button>
	);
}

/** What a pin draws from its mark: a level change that leaves these alone does not render it again. */
const samePin = (a: PinMarkProps, b: PinMarkProps): boolean =>
	a.done === b.done &&
	a.group === b.group &&
	a.hit === b.hit &&
	a.marker === b.marker &&
	a.named === b.named &&
	a.onSelect === b.onSelect &&
	a.mark.id === b.mark.id &&
	a.mark.kind === b.mark.kind &&
	a.mark.picked === b.mark.picked &&
	a.mark.ids.length === b.mark.ids.length &&
	a.mark.x === b.mark.x &&
	a.mark.y === b.mark.y;

/** One pin; drawn again only when what it shows changes (most level changes move no pin). */
export const PinMark = memo(PinMarkView, samePin);

interface CountMarkProps {
	/** A bubble's: the group of the marker it grew from, whose icon it shows. */
	group?: StageGroup;
	/** Id of the pile's list, when it is open. */
	listId?: string;
	mark: Mark;
	/** A pile's badge took the keyboard focus. */
	onFocusPile?: (mark: Mark) => void;
	onOpen: (mark: Mark) => void;
	open?: boolean;
}

function CountMarkView({
	group,
	listId,
	mark,
	onFocusPile,
	onOpen,
	open,
}: CountMarkProps) {
	const bubble = mark.kind === "bubble";
	const pile = mark.kind === "pile";
	const count = bubble ? mark.ids.length : mark.ids.length - 1;
	const noun = count === 1 ? "marker" : "markers";
	let label = `${count} ${noun} here. Zoom in to see them.`;
	if (pile) {
		label = `${count} more ${noun} on this spot. Show the list.`;
	} else if (!bubble) {
		label = `${count} more ${noun} here. Zoom in to see them.`;
	}
	return (
		<button
			aria-controls={pile && open ? listId : undefined}
			aria-expanded={pile ? Boolean(open) : undefined}
			aria-label={label}
			className={pile ? "moco-cluster moco-pile-more" : "moco-cluster"}
			data-badge={bubble ? undefined : ""}
			data-id={bubble ? mark.id : `${mark.id}#badge`}
			data-kind={mark.kind}
			data-label={bubble ? `${count} here` : `${count} more here`}
			data-open={open ? "" : undefined}
			onClick={() => onOpen(mark)}
			onFocus={
				pile
					? (event) => {
							// Only a Tab brings the spot into view: a click or tap also
							// focuses the badge, and flying then would redraw the pile
							// and close the list it just opened.
							if (event.currentTarget.matches(":focus-visible")) {
								onFocusPile?.(mark);
							}
						}
					: undefined
			}
			style={
				{
					// A sign without colours of its own is drawn in its category colour.
					"--pin-fill": bubble ? CATEGORY_STYLE[mark.leadCat].color : undefined,
					// Bubbles grow with their count; a "+N" badge keeps map.css's size (BADGE_PX).
					"--size": bubble ? `${bubbleBasePx(count)}px` : undefined,
					left: mark.x * UNIT,
					top: mark.y * UNIT,
				} as CSSProperties
			}
			tabIndex={pile ? 0 : -1}
			type="button"
		>
			{bubble ? (
				<>
					<MarkerPicture group={group} marker={{ cat: mark.leadCat }} />
					<span className="moco-cluster-count">{countText(count)}</span>
				</>
			) : (
				`+${countText(count)}`
			)}
		</button>
	);
}

/**
 * A count: a bubble standing for its markers, or the "+N" badge on the
 * shoulder of a stack's or pile's pin. A bubble or a stack zooms in until its
 * markers stand apart; a pile's badge opens the list of what is on the spot.
 * A pile's badge is in the Tab order (no zoom reaches what is under it) and
 * brings its spot into view when it takes the keyboard focus.
 */
export const CountMark = memo(CountMarkView);
