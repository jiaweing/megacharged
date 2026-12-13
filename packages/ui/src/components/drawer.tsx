"use client";

import { Drawer as DrawerPrimitive } from "@base-ui/react/drawer";
import { cn } from "@mocodb/ui/lib/utils";
import { XIcon } from "lucide-react";
import type * as React from "react";

/**
 * The phone's bottom drawer: one card for every popover, menu and panel
 * that opens on a phone. It floats 8 px in from the sides and the bottom,
 * above the home bar, with all four corners rounded, a grab bar on top and
 * a body that scrolls inside it. It is never taller than half the screen
 * (50dvh). Swipe it down, tap outside it or press Escape to close it.
 *
 * The map's own sheets (apps/web components/screen/sheet.tsx) rest at
 * several heights over a map that stays live; they wear this same card
 * through DRAWER_SURFACE, DRAWER_GRIP_BAR and DRAWER_CLOSE_BUTTON.
 */

/** The card: half the screen at most, its parts in a column. */
export const DRAWER_SURFACE =
	"moco-island flex max-h-[50dvh] flex-col overflow-hidden rounded-[1.75rem] text-card-foreground";

/** The grab bar on top of the card. */
export const DRAWER_GRIP_BAR = "h-1.5 w-10 rounded-full bg-foreground/25";

/** The round close button in the card's title row. */
export const DRAWER_CLOSE_BUTTON =
	"flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-foreground outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60";

/** Where the card floats: 8 px from the edges, clear of the home bar. */
export const DRAWER_FLOAT =
	"inset-x-2 bottom-[calc(0.5rem+env(safe-area-inset-bottom,0px))]";

/** The slide: follows the finger, eases in and out, still with reduced motion. */
const SLIDE =
	"[transform:translateY(var(--drawer-swipe-movement-y))] transition-transform duration-[400ms] ease-[cubic-bezier(0.32,0.72,0,1)] data-swiping:select-none data-swiping:duration-0 data-starting-style:[transform:translateY(calc(100%+1rem))] data-ending-style:[transform:translateY(calc(100%+1rem))] data-ending-style:duration-[calc(var(--drawer-swipe-strength)*400ms)] motion-reduce:transition-none";

function Drawer({ ...props }: DrawerPrimitive.Root.Props) {
	return <DrawerPrimitive.Root data-slot="drawer" {...props} />;
}

function DrawerTrigger({ ...props }: DrawerPrimitive.Trigger.Props) {
	return <DrawerPrimitive.Trigger data-slot="drawer-trigger" {...props} />;
}

function DrawerClose({ ...props }: DrawerPrimitive.Close.Props) {
	return <DrawerPrimitive.Close data-slot="drawer-close" {...props} />;
}

/** The dimmed page behind the card, the card and its grab bar. */
function DrawerContent({
	children,
	className,
	...props
}: DrawerPrimitive.Popup.Props) {
	return (
		<DrawerPrimitive.Portal>
			<DrawerPrimitive.Backdrop
				className="fixed inset-0 z-50 bg-black/40 opacity-[calc(1-var(--drawer-swipe-progress,0))] transition-opacity duration-[400ms] ease-[cubic-bezier(0.32,0.72,0,1)] data-ending-style:opacity-0 data-starting-style:opacity-0 data-swiping:duration-0 motion-reduce:transition-none"
				data-slot="drawer-backdrop"
			/>
			<DrawerPrimitive.Viewport
				className="fixed inset-0 z-50 flex items-end justify-center px-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))]"
				data-slot="drawer-viewport"
			>
				<DrawerPrimitive.Popup
					className={cn(
						DRAWER_SURFACE,
						SLIDE,
						"relative w-full max-w-xl outline-none",
						className
					)}
					data-slot="drawer-content"
					{...props}
				>
					<div
						aria-hidden="true"
						className="flex h-6 shrink-0 cursor-grab items-center justify-center active:cursor-grabbing"
					>
						<span className={DRAWER_GRIP_BAR} />
					</div>
					{children}
				</DrawerPrimitive.Popup>
			</DrawerPrimitive.Viewport>
		</DrawerPrimitive.Portal>
	);
}

/** The title row under the grab bar: a title (or tabs), then the close button. */
function DrawerHeader({
	children,
	className,
	closeLabel = "Close",
	...props
}: React.ComponentProps<"div"> & { closeLabel?: string }) {
	return (
		<div
			className={cn("flex shrink-0 items-center gap-2 px-4 pb-2", className)}
			data-slot="drawer-header"
			{...props}
		>
			<div className="min-w-0 flex-1">{children}</div>
			<DrawerPrimitive.Close
				aria-label={closeLabel}
				className={DRAWER_CLOSE_BUTTON}
			>
				<XIcon className="size-4 stroke-3" />
			</DrawerPrimitive.Close>
		</div>
	);
}

function DrawerTitle({ className, ...props }: DrawerPrimitive.Title.Props) {
	return (
		<DrawerPrimitive.Title
			className={cn(
				"truncate font-black font-heading text-base text-heading uppercase tracking-tight",
				className
			)}
			data-slot="drawer-title"
			{...props}
		/>
	);
}

/** The part of the card that scrolls; the grab bar and title row stay put. */
function DrawerBody({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			className={cn(
				"scroll-lane min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-5",
				className
			)}
			data-slot="drawer-body"
			{...props}
		/>
	);
}

export {
	Drawer,
	DrawerBody,
	DrawerClose,
	DrawerContent,
	DrawerHeader,
	DrawerTitle,
	DrawerTrigger,
};
