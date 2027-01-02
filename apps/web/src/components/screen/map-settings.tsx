"use client";

import { cn } from "@mocodb/ui/lib/utils";
import { Settings2Icon } from "lucide-react";
import type { ComponentProps } from "react";

import type { MapOptions } from "@/components/map/use-map-settings";
import { useLatePart } from "@/lib/use-late-part";

/** One of the map's buttons, inside its capsule. */
export const TOOL_BUTTON =
	"flex size-10 items-center justify-center rounded-full outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/60 active:scale-95 aria-expanded:bg-muted motion-reduce:transition-none [&_svg]:size-4.5 [&_svg]:stroke-[2.5]";

/** The settings button, before and after its card is there. */
export function SettingsButton({
	className,
	...props
}: Omit<ComponentProps<"button">, "type">) {
	return (
		<button
			aria-label="Map settings"
			className={cn(TOOL_BUTTON, className)}
			title="Map settings"
			{...props}
			type="button"
		>
			<Settings2Icon />
		</button>
	);
}

const loadCard = () =>
	import("./map-settings-card").then((parts) => parts.MapSettingsCard);

/**
 * The settings every map shares. Their card, with the popover library behind
 * it, is not in the page's first script: this button stands in for the
 * card's own until the first press.
 */
export function MapSettings({ options }: { options: MapOptions }) {
	const [Card, bringCard] = useLatePart(loadCard);
	return Card ? (
		<Card options={options} />
	) : (
		<SettingsButton
			aria-expanded={false}
			aria-haspopup="dialog"
			onClick={bringCard}
		/>
	);
}
