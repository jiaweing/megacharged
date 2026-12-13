"use client";

import { Button } from "@mocodb/ui/components/button";
import {
	DropDrawer,
	DropDrawerContent,
	DropDrawerItem,
	DropDrawerTrigger,
} from "@mocodb/ui/components/drop-drawer";
import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";

export function ModeToggle() {
	const { setTheme } = useTheme();

	return (
		<DropDrawer>
			<DropDrawerTrigger
				render={
					<Button
						className="text-white hover:text-white aria-expanded:text-white hover:[--slab:rgb(255_255_255/15%)] aria-expanded:[--slab:rgb(255_255_255/15%)]"
						size="icon"
						variant="ghost"
					/>
				}
			>
				<Sun className="size-5 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
				<Moon className="absolute size-5 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
				<span className="sr-only">Toggle theme</span>
			</DropDrawerTrigger>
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
