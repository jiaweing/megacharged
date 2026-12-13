import {
	Drawer,
	DrawerBody,
	DrawerContent,
	DrawerHeader,
	DrawerTitle,
} from "@mocodb/ui/components/drawer";
import { usePhone } from "@mocodb/ui/hooks/use-phone";
import {
	type FocusEvent,
	type KeyboardEvent,
	type ReactNode,
	useEffect,
	useRef,
	useState,
} from "react";

import type { Mark } from "@/lib/map/marks";
import type { StageGroup, StageMarker } from "@/lib/map/model";
import { UNIT } from "@/lib/map/zoom-level";

import { CATEGORY_STYLE } from "./category-style";
import { GroupBadge } from "./group-badge";

/**
 * The list of a pile: every marker on one spot that no zoom can split, each a
 * button that picks it. Opens from the pile's "+N" badge, stands on the spot
 * in the map's moving layer, closes on a pick, Escape or a tap elsewhere.
 * On a phone it opens as the bottom drawer instead (PhoneList).
 * Look: packages/ui map-labels.css (.moco-pile-list and its parts).
 */
export function PileList({
	byGroup,
	byId,
	id,
	kindOf,
	mark,
	onClose,
	onSelect,
}: {
	byGroup: ReadonlyMap<string, StageGroup>;
	byId: ReadonlyMap<string, StageMarker>;
	id: string;
	/** What a marker is, as its card names it ("Campaign boss"). */
	kindOf?: (marker: StageMarker) => string;
	mark: Mark;
	onClose: () => void;
	onSelect?: (id: string | undefined) => void;
}) {
	const phone = usePhone();
	const items = (pick: (markerId: string) => void) =>
		mark.ids.map((markerId) => {
			const marker = byId.get(markerId);
			if (!marker) {
				return null;
			}
			const group = byGroup.get(marker.g);
			return (
				<li key={markerId}>
					<button
						aria-current={
							markerId === mark.lead && mark.picked ? "true" : undefined
						}
						className="moco-pile-item"
						data-cat={marker.cat}
						data-marker-type={group?.type}
						onClick={() => pick(markerId)}
						type="button"
					>
						<GroupBadge
							cat={marker.cat}
							className="moco-pile-badge"
							glyph={group?.glyph}
							iconUrl={group?.iconUrl}
							still={group?.still}
							type={group?.type}
						/>
						<span className="moco-pile-text">
							<span className="moco-pile-name">{marker.label}</span>
							<span className="moco-pile-kind">
								{kindOf?.(marker) ?? CATEGORY_STYLE[marker.cat].plural}
							</span>
						</span>
					</button>
				</li>
			);
		});
	const label = `${mark.ids.length} markers on this spot`;

	if (phone) {
		return (
			<PhoneList label={label} onClose={onClose} onSelect={onSelect}>
				{items}
			</PhoneList>
		);
	}
	return (
		<SpotList id={id} label={label} mark={mark} onClose={onClose}>
			{items((markerId) => {
				onSelect?.(markerId);
				onClose();
			})}
		</SpotList>
	);
}

/** Phone: the pile's markers in the bottom drawer, big rows a thumb can hit. */
function PhoneList({
	children,
	label,
	onClose,
	onSelect,
}: {
	children: (pick: (markerId: string) => void) => ReactNode;
	label: string;
	onClose: () => void;
	onSelect?: (id: string | undefined) => void;
}) {
	// Closes with its slide first, then leaves the map.
	const [open, setOpen] = useState(true);
	return (
		<Drawer
			onOpenChange={setOpen}
			onOpenChangeComplete={(next) => {
				if (!next) {
					onClose();
				}
			}}
			open={open}
		>
			<DrawerContent aria-label={label}>
				<DrawerHeader>
					<DrawerTitle>{label}</DrawerTitle>
				</DrawerHeader>
				<DrawerBody className="px-2">
					<ul className="moco-pile-items">
						{children((markerId) => {
							onSelect?.(markerId);
							setOpen(false);
						})}
					</ul>
				</DrawerBody>
			</DrawerContent>
		</Drawer>
	);
}

/** Desktop and iPad: the list standing on the spot, as a menu does. */
function SpotList({
	children,
	id,
	label,
	mark,
	onClose,
}: {
	children: ReactNode;
	id: string;
	label: string;
	mark: Mark;
	onClose: () => void;
}) {
	const listRef = useRef<HTMLDivElement>(null);

	// The first thing in the list takes the keyboard, as a menu does.
	useEffect(() => {
		listRef.current?.querySelector("button")?.focus({ preventScroll: true });
	}, []);

	const badgeSelector = `[data-id="${CSS.escape(`${mark.id}#badge`)}"]`;
	/** Is this element the list, inside it, or the pile's own badge? */
	const ownsElement = (target: Element | null) =>
		Boolean(
			target?.closest(`#${CSS.escape(id)}`) || target?.closest(badgeSelector)
		);

	// A tap or click anywhere else closes the list.
	// biome-ignore lint/correctness/useExhaustiveDependencies: ownsElement reads only id and mark.id
	useEffect(() => {
		const onDown = (event: PointerEvent) => {
			if (!ownsElement(event.target as Element | null)) {
				onClose();
			}
		};
		document.addEventListener("pointerdown", onDown, true);
		return () => document.removeEventListener("pointerdown", onDown, true);
	}, [id, mark.id, onClose]);

	// The keyboard leaving the list (Tab past its end) closes it too.
	const onBlur = (event: FocusEvent<HTMLDivElement>) => {
		const next = event.relatedTarget as Element | null;
		if (next && !ownsElement(next)) {
			onClose();
		}
	};

	const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		const buttons = [
			...(listRef.current?.querySelectorAll("button") ?? []),
		] as HTMLButtonElement[];
		const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
		const step: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };
		if (event.key === "Escape") {
			event.preventDefault();
			event.stopPropagation();
			// Back to the "+N" that opened it, as a menu does.
			const badge = document.querySelector<HTMLElement>(badgeSelector);
			onClose();
			badge?.focus({ preventScroll: true });
		} else if (event.key in step && buttons.length > 0) {
			event.preventDefault();
			const next =
				(at + (step[event.key] ?? 0) + buttons.length) % buttons.length;
			buttons[next]?.focus();
		}
	};

	return (
		// biome-ignore lint/a11y/noNoninteractiveElementInteractions: the dialog takes Escape and the arrow keys for the buttons inside it
		<div
			aria-label={label}
			className="moco-pile-list"
			data-for={mark.id}
			id={id}
			onBlur={onBlur}
			onKeyDown={onKeyDown}
			ref={listRef}
			role="dialog"
			style={{ left: mark.x * UNIT, top: mark.y * UNIT }}
		>
			<ul className="moco-pile-items">{children}</ul>
		</div>
	);
}
