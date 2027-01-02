"use client";

import {
	Credenza,
	CredenzaContent,
	CredenzaTrigger,
} from "@mocodb/ui/components/credenza";
import { useEffect, useState } from "react";

import { AreaAtlas } from "./area-atlas";
import { type MapPickerProps, PickerButton } from "./map-picker";

/**
 * Opened by touch? The first press lands on the button that stood in for this
 * card's own, so its kind is not known here: the screen tells instead.
 */
const byTouch = (type: string) =>
	type === "touch" || (type === "" && matchMedia("(pointer: coarse)").matches);

/**
 * The map picker with its card: the open map's name, opening the atlas in
 * a card that drops down under it (on a phone, the bottom drawer). The
 * card's list scrolls inside the card; the map stays in view around it.
 */
export function MapPickerCard({
	atlas,
	current,
	name,
	onOpenChange,
	onPick,
	open,
}: MapPickerProps) {
	// It comes in with the picker already open: closed for its first render, so
	// it opens with its usual motion.
	const [here, setHere] = useState(false);
	useEffect(() => setHere(true), []);
	return (
		<Credenza onOpenChange={onOpenChange} open={open && here}>
			<CredenzaTrigger render={<PickerButton name={name} />} />
			<CredenzaContent
				aria-label="Pick a map"
				// A solid island like the panels on the map (island.css).
				className="moco-island h-[min(40rem,var(--available-height))] w-[min(44rem,var(--available-width))] rounded-[1.5rem] shadow-(--island-shadow)"
				// Every map is in it: the same height however short a search makes the list.
				drawerLong
				// Focus lands on the map on screen, so a neighbour is one arrow
				// key away, or on the search when a filter leaves that map out.
				// Not on touch: no keyboard to use it there.
				initialFocus={(type) =>
					byTouch(type)
						? false
						: (document.querySelector<HTMLElement>(
								'[data-slot="popover-content"] [data-pick][aria-current="true"]'
							) ??
							document.querySelector<HTMLElement>(
								'[data-slot="popover-content"] [data-list-search]'
							) ??
							true)
				}
			>
				<AreaAtlas
					atlas={atlas}
					current={current}
					onClose={() => onOpenChange(false)}
					onPick={onPick}
				/>
			</CredenzaContent>
		</Credenza>
	);
}
