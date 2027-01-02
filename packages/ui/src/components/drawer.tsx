"use client";

import { Drawer as DrawerPrimitive } from "@base-ui/react/drawer";
import {
	DRAWER_CLOSE_BUTTON,
	DRAWER_SURFACE,
	DrawerGrip,
} from "@mocodb/ui/components/drawer-look";
import { useDrawerPull } from "@mocodb/ui/hooks/use-drawer-pull";
import { CLOSED } from "@mocodb/ui/lib/drawer-pull";
import { cn } from "@mocodb/ui/lib/utils";
import { XIcon } from "lucide-react";
import {
	type ComponentProps,
	createContext,
	type RefObject,
	use,
	useEffect,
	useRef,
	useState,
} from "react";

/**
 * The phone's bottom drawer: one card for every popover, menu and panel
 * that opens on a phone. It floats 8 px in from the sides and the bottom,
 * above the home bar, with all four corners rounded, a grab bar on top and
 * a body that scrolls inside it.
 *
 * It opens as tall as what is in it, half the screen (50dvh) at most. One
 * with more than that in it can be pulled up to nearly the whole screen, and
 * down again to half and then away; a tap on its grab bar goes between the
 * two heights, and typing in a field takes it up, clear of the keyboard. The
 * card itself grows and shrinks, so buttons under its body are in view at
 * every height. The pull is hooks/use-drawer-pull.ts. A tap outside it and
 * Escape close it too.
 *
 * The map's own sheets (apps/web components/screen/sheet.tsx) rest at
 * several heights over a map that stays live; they wear this same card
 * (drawer-look.tsx).
 */

/** Nearly the whole screen: 20 px of the page stay in view over the card. */
const TALL =
	"[--drawer-tall:calc(100dvh_-_1.75rem_-_env(safe-area-inset-top,0px)_-_env(safe-area-inset-bottom,0px)_-_var(--keyboard,0px))]";

/** The slide: follows the finger, eases to every rest, still with reduced motion. */
const SLIDE =
	"[transform:translateY(var(--drawer-pull,0px))] transition-[transform,height] duration-[400ms] ease-[cubic-bezier(0.32,0.72,0,1)] data-pulling:duration-0 data-starting-style:[transform:translateY(calc(100%+1rem))] data-ending-style:[transform:translateY(calc(100%+1rem))] motion-reduce:transition-none";

/** Closes the drawer around it, with its slide. */
const CloseContext =
	createContext<RefObject<DrawerPrimitive.Root.Actions | null> | null>(null);

function Drawer({ ...props }: Omit<DrawerPrimitive.Root.Props, "actionsRef">) {
	const actions = useRef<DrawerPrimitive.Root.Actions | null>(null);
	return (
		<CloseContext value={actions}>
			<DrawerPrimitive.Root data-slot="drawer" {...props} actionsRef={actions} />
		</CloseContext>
	);
}

function DrawerTrigger({ ...props }: DrawerPrimitive.Trigger.Props) {
	return <DrawerPrimitive.Trigger data-slot="drawer-trigger" {...props} />;
}

function DrawerClose({ ...props }: DrawerPrimitive.Close.Props) {
	return <DrawerPrimitive.Close data-slot="drawer-close" {...props} />;
}

/** Does a body in the card have more in it than it shows? */
const overflows = (card: Element): boolean =>
	[...card.querySelectorAll("[data-slot='drawer-body']")].some(
		(body) => body.scrollHeight > body.clientHeight + 1
	);

/**
 * Has the card had more in it than half the screen shows? It stays so until
 * it closes, so a search that leaves little does not move the card.
 */
function useLong(card: HTMLElement | null, known: boolean): boolean {
	const [long, setLong] = useState(false);
	useEffect(() => {
		if (!card) {
			setLong(false);
			return;
		}
		const look = () => {
			if (overflows(card)) {
				setLong(true);
				stop();
			}
		};
		const sizes = new ResizeObserver(look);
		const parts = new MutationObserver(look);
		const stop = () => {
			sizes.disconnect();
			parts.disconnect();
		};
		sizes.observe(card);
		parts.observe(card, { childList: true, subtree: true });
		look();
		return stop;
	}, [card]);
	return known || long;
}

/** The dimmed page behind the card, the card and its grab bar. */
function DrawerContent({
	children,
	className,
	long: known = false,
	...props
}: DrawerPrimitive.Popup.Props & {
	/** Known to hold more than half the screen: it opens at half at once. */
	long?: boolean;
}) {
	const actions = use(CloseContext);
	const [card, setCard] = useState<HTMLElement | null>(null);
	const [full, setFull] = useState(false);
	const long = useLong(card, known);
	const pull = useDrawerPull({
		anywhere: true,
		card,
		heights: () => {
			if (!card) {
				return [];
			}
			const low = full ? window.innerHeight / 2 : card.offsetHeight;
			if (!(long || full)) {
				return [low];
			}
			const tall = Number.parseFloat(getComputedStyle(card).maxHeight);
			return [low, Math.max(low, tall)];
		},
		onRest: (index) => {
			if (index === CLOSED) {
				actions?.current?.close();
			} else {
				setFull(index > 0);
			}
		},
		onType: () => setFull(true),
	});
	// Every opening starts at half again.
	useEffect(() => {
		if (!card) {
			setFull(false);
		}
	}, [card]);

	let height = "max-h-[50dvh]";
	if (full) {
		height = "h-(--drawer-tall) max-h-(--drawer-tall)";
	} else if (long) {
		height = "h-[50dvh] max-h-(--drawer-tall)";
	}
	return (
		<DrawerPrimitive.Portal>
			<DrawerPrimitive.Backdrop
				className="fixed inset-0 z-50 bg-black/40 transition-opacity duration-[400ms] ease-[cubic-bezier(0.32,0.72,0,1)] data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none"
				data-slot="drawer-backdrop"
			/>
			{/* Base UI's own swipe only closes; the pull does that and the heights. */}
			<DrawerPrimitive.Viewport
				className="fixed inset-0 z-50 flex items-end justify-center px-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))]"
				data-base-ui-swipe-ignore=""
				data-slot="drawer-viewport"
			>
				<DrawerPrimitive.Popup
					className={cn(
						DRAWER_SURFACE,
						SLIDE,
						TALL,
						"relative mb-[var(--keyboard,0px)] w-full max-w-xl outline-none",
						height,
						className
					)}
					data-rest={full ? "full" : "half"}
					data-slot="drawer-content"
					ref={setCard}
					{...props}
				>
					<DrawerGrip
						label={full ? "Make this smaller" : "Make this taller"}
						onTap={
							long || full
								? () => {
										if (pull.isTap()) {
											setFull(!full);
										}
									}
								: undefined
						}
					/>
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
}: ComponentProps<"div"> & { closeLabel?: string }) {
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
function DrawerBody({ className, ...props }: ComponentProps<"div">) {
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
