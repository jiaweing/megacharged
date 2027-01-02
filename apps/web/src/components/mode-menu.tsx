"use client";

import {
	DropDrawer,
	DropDrawerContent,
	DropDrawerItem,
	DropDrawerTrigger,
} from "@mocodb/ui/components/drop-drawer";
import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";

import { ModeButton } from "./mode-toggle";

/** The theme switch with its menu, open from the start: a press asked for it (./mode-toggle.tsx). */
export function ModeMenu() {
	const { setTheme } = useTheme();

	return (
		<DropDrawer opens>
			<DropDrawerTrigger render={<ModeButton />} />
			<DropDrawerContent align="end" title="Theme">
				<DropDrawerItem icon={<Sun />} onClick={() => setTheme("light")}>
					Light
				</DropDrawerItem>
				<DropDrawerItem icon={<Moon />} onClick={() => setTheme("dark")}>
					Dark
				</DropDrawerItem>
				<DropDrawerItem icon={<Monitor />} onClick={() => setTheme("system")}>
					System
				</DropDrawerItem>
			</DropDrawerContent>
		</DropDrawer>
	);
}
