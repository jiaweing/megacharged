"use client";

import {
	DRAWER_CLOSE_BUTTON,
	DRAWER_FLOAT,
	DRAWER_SURFACE,
	DrawerGrip,
} from "@mocodb/ui/components/drawer-look";
import { useDrawerPull } from "@mocodb/ui/hooks/use-drawer-pull";
import { usePhone } from "@mocodb/ui/hooks/use-phone";
import { useSwipe } from "@mocodb/ui/hooks/use-swipe";
import { CLOSED } from "@mocodb/ui/lib/drawer-pull";
import { cn } from "@mocodb/ui/lib/utils";
import { XIcon } from "lucide-react";
import { type ReactNode, type RefObject, useState } from "react";

import { useEscapeClose } from "@/lib/use-escape-close";

/**
 * The phone's bottom sheet over the map: a grab handle, a title row and a
 * body that scrolls inside it. It rests at a few heights ("stops"): a low
 * one, half the map and, on a phone, all of it under the top bar. Pulled
 * anywhere it follows the finger between them, and off the bottom it closes;
 * a list in it scrolls at full height or from its middle. A tap on the
 * handle steps to the next height, and typing in it takes it all the way up.
 * An iPad held upright has the two lower heights, pulled by the handle alone.
 *
 * It wears the card of every drawer on a phone (packages/ui drawer-look.tsx)
 * and is pulled the same way (use-drawer-pull.ts): 8 px in from the sides and
 * the bottom, above the phone's home bar (safe-area-inset-bottom) and its
 * keyboard, all four corners rounded. Unlike those drawers it leaves the map
 * live around it, so the map can be moved under it. Esc closes it, as it
 * closes those drawers.
 */

export type SheetStop = "peek" | "half" | "full";

/** The heights, lowest first. An iPad has all but the last. */
const STOPS = ["peek", "half", "full"] as const;

const PEEK_PX = 108;
/** The gap under the sheet (the 0.5rem in DRAWER_FLOAT), and over a full one. */
const GAP_PX = 8;

/** Of the box it sits in, less the home bar; `heightsOf` says the same in pixels. */
const HEIGHT: Record<SheetStop, string> = {
	full: "h-[calc(100%_-_env(safe-area-inset-bottom,0px)_-_1rem_-_var(--keyboard,0px))]",
	half: "h-[max(108px,calc((100%_-_env(safe-area-inset-bottom,0px))_/_2))]",
	peek: "h-[108px]",
};

/** What scrolls in the sheet. */
export const SHEET_BODY =
	"scroll-lane overflow-y-auto overscroll-contain px-4 pb-5";

/** The next height for a tap on the handle. */
function tapped(stop: SheetStop, phone: boolean): SheetStop {
	if (stop === "half") {
		return phone ? "full" : "peek";
	}
	return "half";
}

/** The sheet's heights in pixels where it is now, lowest first. */
function heightsOf(card: HTMLElement | null, phone: boolean): number[] {
	const parent = card?.parentElement;
	if (!(card && parent)) {
		return [];
	}
	const { bottom, marginBottom } = getComputedStyle(card);
	const room =
		parent.clientHeight - Math.max(0, Number.parseFloat(bottom) - GAP_PX || 0);
	const half = Math.max(PEEK_PX, room / 2);
	const covered = Number.parseFloat(marginBottom) || 0;
	return phone
		? [PEEK_PX, half, Math.max(half, room - 2 * GAP_PX - covered)]
		: [PEEK_PX, half];
}

export function Sheet({
	actions,
	bodyRef,
	children,
	className,
	label,
	onClose,
	onStop,
	onSwipe,
	pages,
	stop: asked,
	title,
}: {
	/** Buttons in the title row, before the close button. */
	actions?: ReactNode;
	/** The scrolling body, for lists that load what is in view. */
	bodyRef?: RefObject<HTMLDivElement | null>;
	children?: ReactNode;
	className?: string;
	/** Accessible name of the sheet. */
	label: string;
	onClose: () => void;
	onStop: (stop: SheetStop) => void;
	/** Phone: a flick across the sheet, 1 to the next thing and -1 to the one before. */
	onSwipe?: (step: -1 | 1) => void;
	/** In place of the body: pages side by side that scroll by themselves (tab-sheet.tsx). */
	pages?: ReactNode;
	stop: SheetStop;
	/** The row under the handle: a name or tabs. */
	title: ReactNode;
}) {
	const phone = usePhone();
	const [card, setCard] = useState<HTMLElement | null>(null);
	// A phone turned into something wider keeps no height it does not have.
	const stop = asked === "full" && !phone ? "half" : asked;
	const next = tapped(stop, phone);
	const shrinks = STOPS.indexOf(next) < STOPS.indexOf(stop);
	useEscapeClose(onClose);
	useSwipe(card, phone ? onSwipe : undefined);
	const pull = useDrawerPull({
		anywhere: phone,
		card,
		heights: () => heightsOf(card, phone),
		onRest: (index) => {
			const rest = STOPS[index];
			if (index === CLOSED) {
				onClose();
			} else if (rest) {
				onStop(rest);
			}
		},
		onType: () => {
			if (phone) {
				onStop("full");
			}
		},
	});

	return (
		<div
			aria-label={label}
			className={cn(
				DRAWER_SURFACE,
				DRAWER_FLOAT,
				"pointer-events-auto absolute z-30 mb-[var(--keyboard,0px)] [transform:translateY(var(--drawer-pull,0px))]",
				"transition-[transform,height] duration-200 ease-out data-pulling:duration-0 motion-reduce:transition-none",
				// Sideways is a flick to the next thing, not the browser's.
				phone && onSwipe && "touch-pan-y",
				HEIGHT[stop],
				className
			)}
			data-sheet-stop={stop}
			ref={setCard}
			role="dialog"
		>
			<DrawerGrip
				label={shrinks ? "Make this smaller" : "Make this taller"}
				onTap={() => {
					if (pull.isTap()) {
						onStop(next);
					}
				}}
			/>
			<div className="flex shrink-0 items-center gap-2 px-4 pb-2">
				<div className="min-w-0 flex-1">{title}</div>
				{actions}
				<button
					aria-label="Close"
					className={DRAWER_CLOSE_BUTTON}
					onClick={onClose}
					type="button"
				>
					<XIcon className="size-4 stroke-3" />
				</button>
			</div>
			{pages ?? (
				<div className={cn(SHEET_BODY, "min-h-0 flex-1")} ref={bodyRef}>
					{children}
				</div>
			)}
		</div>
	);
}
