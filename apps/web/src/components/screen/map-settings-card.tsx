"use client";

import {
	Credenza,
	CredenzaBody,
	CredenzaContent,
	CredenzaHeader,
	CredenzaTrigger,
} from "@mocodb/ui/components/credenza";
import { useEffect, useState } from "react";

import { SettingSwitch } from "@/components/map/filter-rows";
import type { MapOptions } from "@/components/map/use-map-settings";

import { SettingsButton } from "./map-settings";

/**
 * The settings every map shares: grouping, names and found marks, in a card
 * beside the settings button (on a phone, the bottom drawer). Opens by itself
 * when it comes in: a press asked for it (./map-settings.tsx).
 */
export function MapSettingsCard({ options }: { options: MapOptions }) {
	const { foundEverywhere, settings } = options;
	// After the first render, closed, so it opens with its usual motion.
	const [open, setOpen] = useState(false);
	useEffect(() => setOpen(true), []);
	const foundHint = settings.hideFound
		? `${foundEverywhere} found, not shown`
		: `${foundEverywhere} found, shown with a tick`;
	return (
		<Credenza onOpenChange={setOpen} open={open}>
			<CredenzaTrigger render={<SettingsButton />} />
			<CredenzaContent
				align="start"
				aria-label="Settings for every map"
				className="moco-island w-64 rounded-[1.25rem] text-popover-foreground shadow-(--island-shadow)"
				side="left"
				sideOffset={12}
			>
				<CredenzaHeader className="sr-only">Map settings</CredenzaHeader>
				<CredenzaBody
					className="min-h-0 overflow-y-auto p-1.5"
					drawerClassName="px-2"
				>
					<h3 className="flex items-baseline justify-between gap-2 px-3 pt-1.5 pb-1 font-bold font-label text-[0.7rem] text-muted-foreground uppercase tracking-wider">
						All pins, every map
						{foundEverywhere > 0 ? (
							<button
								className="rounded-sm font-bold font-label text-[0.7rem] text-heading-accent normal-case tracking-normal outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/60"
								onClick={options.clearFound}
								title="Forget every found mark, on every map"
								type="button"
							>
								Clear found
							</button>
						) : null}
					</h3>
					<SettingSwitch
						hint={
							settings.grouped
								? "Close pins share a count"
								: "Only pins on one spot share"
						}
						label="Group nearby"
						on={settings.grouped}
						onToggle={() => options.set("grouped", !settings.grouped)}
					/>
					<SettingSwitch
						hint={
							settings.names
								? "By each pin with room for it"
								: "Only on the pin you pick"
						}
						label="Pin names"
						on={settings.names}
						onToggle={() => options.set("names", !settings.names)}
					/>
					<SettingSwitch
						hint={
							foundEverywhere > 0 ? foundHint : "Tick a pin off on its card"
						}
						label="Hide found"
						on={settings.hideFound}
						onToggle={() => options.set("hideFound", !settings.hideFound)}
					/>
				</CredenzaBody>
			</CredenzaContent>
		</Credenza>
	);
}
