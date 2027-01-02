"use client";

import { cn } from "@mocodb/ui/lib/utils";
import { ChevronDownIcon, RouteIcon } from "lucide-react";
import { type ComponentProps, useEffect } from "react";

import type { Atlas } from "@/lib/map/model";
import { useLatePart } from "@/lib/use-late-part";

export interface MapPickerProps {
	atlas: Atlas;
	/** Address value of the map on screen (AreaAtlas). */
	current: string;
	name: string;
	onOpenChange: (open: boolean) => void;
	onPick: (slug: string) => void;
	open: boolean;
}

/** The open map's name as a button, before and after its card is there. */
export function PickerButton({
	className,
	name,
	...props
}: Omit<ComponentProps<"button">, "name" | "type"> & { name: string }) {
	return (
		<button
			className={cn(
				"group flex h-9 min-w-0 items-center gap-2 rounded-full bg-white/10 pr-2.5 pl-3 text-left text-white outline-none hover:bg-white/20 focus-visible:ring-3 focus-visible:ring-moco-cyan/60 data-popup-open:bg-white/20 max-md:order-1 max-md:flex-1 md:max-w-[19rem]",
				className
			)}
			{...props}
			type="button"
		>
			<RouteIcon
				aria-hidden="true"
				className="size-4 shrink-0 stroke-[2.5] text-moco-cyan"
			/>
			<span className="min-w-0 flex-1 truncate font-label font-semibold text-sm">
				{name}
			</span>
			<span className="sr-only">Pick another map</span>
			<ChevronDownIcon
				aria-hidden="true"
				className="size-4 shrink-0 stroke-3 text-white/70 transition-transform group-hover:translate-y-0.5 group-data-popup-open:translate-y-0 group-data-popup-open:rotate-180"
			/>
		</button>
	);
}

const loadCard = () =>
	import("./map-picker-card").then((parts) => parts.MapPickerCard);

/**
 * The map picker in the top bar. Its card, with every map in it and the
 * popover library behind it, is not in the page's first script: this button
 * stands in for the card's own until the picker first opens.
 */
export function MapPicker(props: MapPickerProps) {
	const { name, onOpenChange, open } = props;
	const [Card, bringCard] = useLatePart(loadCard);
	useEffect(() => {
		if (open) {
			bringCard();
		}
	}, [bringCard, open]);
	return Card ? (
		<Card {...props} />
	) : (
		<PickerButton
			aria-expanded={false}
			aria-haspopup="dialog"
			name={name}
			onClick={() => {
				onOpenChange(true);
				bringCard();
			}}
		/>
	);
}
