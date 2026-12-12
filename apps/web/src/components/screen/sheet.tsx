"use client";

import { cn } from "@mocodb/ui/lib/utils";
import { XIcon } from "lucide-react";
import {
	type ReactNode,
	type PointerEvent as ReactPointerEvent,
	type RefObject,
	useEffect,
	useRef,
	useState,
} from "react";

/**
 * The phone's bottom sheet over the map: a grab handle, a title row and a
 * body that scrolls inside it. It rests at a few heights ("stops"): drag the
 * handle or tap it to move between them, drag it off the bottom to close.
 * It is never taller than half the screen (50dvh), so the map stays in view
 * above it; the handle and title row stay put while the body scrolls.
 * Heights are worked out from the box the sheet sits in.
 *
 * It floats as a card: 8 px in from the sides and the bottom, above the
 * phone's home bar (safe-area-inset-bottom), all four corners rounded.
 */

/** Where the sheet floats: 8 px from the edges, clear of the home bar. */
const SHEET_FLOAT =
	"inset-x-2 bottom-[calc(0.5rem+env(safe-area-inset-bottom,0px))]";

export type SheetStop = "peek" | "half";

const PEEK_PX = 108;
/** The tallest a sheet gets: half the box it sits in (and 50dvh in CSS). */
const HALF = 0.5;
/** The gap under the sheet without a home bar (the 0.5rem in SHEET_FLOAT). */
const BOTTOM_GAP_PX = 8;
/** Dragged this far under the lowest stop, the sheet closes. */
const CLOSE_PULL_PX = 56;
/** Less movement than this is a tap on the handle, not a drag. */
const TAP_PX = 6;

const tallest = (room: number): number =>
	Math.max(PEEK_PX, Math.round(room * HALF));

const heightOf = (stop: SheetStop, room: number): number =>
	stop === "peek" ? PEEK_PX : tallest(room);

export function Sheet({
	bodyRef,
	children,
	className,
	label,
	onClose,
	onStop,
	stop,
	stops,
	title,
}: {
	/** The scrolling body, for lists that load what is in view. */
	bodyRef?: RefObject<HTMLDivElement | null>;
	children: ReactNode;
	className?: string;
	/** Accessible name of the sheet. */
	label: string;
	onClose: () => void;
	onStop: (stop: SheetStop) => void;
	stop: SheetStop;
	/** The heights this sheet rests at, lowest first. */
	stops: readonly SheetStop[];
	/** The row under the handle: a name, tabs, a close button of its own. */
	title: ReactNode;
}) {
	const box = useRef<HTMLDivElement>(null);
	const [room, setRoom] = useState(0);
	const [dragged, setDragged] = useState<number | undefined>(undefined);
	const drag = useRef<{ from: number; moved: number; start: number } | null>(
		null
	);

	useEffect(() => {
		const parent = box.current?.parentElement;
		if (!parent) {
			return;
		}
		// The home bar lifts the sheet; its tallest stop shrinks by as much.
		const measure = () => {
			const lifted = box.current
				? Number.parseFloat(getComputedStyle(box.current).bottom) -
					BOTTOM_GAP_PX
				: 0;
			setRoom(parent.clientHeight - Math.max(0, lifted || 0));
		};
		measure();
		const watcher = new ResizeObserver(measure);
		watcher.observe(parent);
		return () => watcher.disconnect();
	}, []);

	const resting = room > 0 ? heightOf(stop, room) : undefined;
	const height = dragged ?? resting;

	const onDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
		if (resting === undefined) {
			return;
		}
		event.currentTarget.setPointerCapture(event.pointerId);
		drag.current = { from: resting, moved: 0, start: event.clientY };
	};
	const onMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
		const state = drag.current;
		if (!state) {
			return;
		}
		const delta = state.start - event.clientY;
		state.moved = Math.max(state.moved, Math.abs(delta));
		setDragged(Math.max(40, Math.min(tallest(room), state.from + delta)));
	};
	const onUp = () => {
		const state = drag.current;
		drag.current = null;
		const at = dragged;
		setDragged(undefined);
		if (!state) {
			return;
		}
		if (state.moved < TAP_PX || at === undefined) {
			// A tap steps to the next stop up, and from the top back to the lowest.
			const index = stops.indexOf(stop);
			const next = stops[(index + 1) % stops.length];
			if (next) {
				onStop(next);
			}
			return;
		}
		const lowest = stops[0] ? heightOf(stops[0], room) : PEEK_PX;
		if (at < lowest - CLOSE_PULL_PX) {
			onClose();
			return;
		}
		let best = stop;
		let gap = Number.POSITIVE_INFINITY;
		for (const candidate of stops) {
			const distance = Math.abs(heightOf(candidate, room) - at);
			if (distance < gap) {
				gap = distance;
				best = candidate;
			}
		}
		onStop(best);
	};

	return (
		<div
			aria-label={label}
			className={cn(
				"moco-island pointer-events-auto absolute z-30 flex max-h-[50dvh] flex-col overflow-hidden rounded-[1.75rem] text-card-foreground",
				SHEET_FLOAT,
				dragged === undefined &&
					"transition-[height] duration-200 ease-out motion-reduce:transition-none",
				className
			)}
			data-sheet-stop={stop}
			ref={box}
			role="dialog"
			style={{ height: height === undefined ? "50%" : `${height}px` }}
		>
			<button
				aria-label="Drag to resize, tap for the next size"
				className="flex h-6 w-full shrink-0 cursor-grab touch-none items-center justify-center outline-none active:cursor-grabbing"
				onPointerCancel={onUp}
				onPointerDown={onDown}
				onPointerMove={onMove}
				onPointerUp={onUp}
				type="button"
			>
				<span
					aria-hidden="true"
					className="h-1.5 w-10 rounded-full bg-foreground/25"
				/>
			</button>
			<div className="flex shrink-0 items-center gap-2 px-4 pb-2">
				<div className="min-w-0 flex-1">{title}</div>
				<button
					aria-label="Close"
					className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-foreground outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60"
					onClick={onClose}
					type="button"
				>
					<XIcon className="size-4 stroke-3" />
				</button>
			</div>
			<div
				className="scroll-lane min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-5"
				ref={bodyRef}
			>
				{children}
			</div>
		</div>
	);
}
