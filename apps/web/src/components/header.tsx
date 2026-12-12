"use client";

import { LayoutGridIcon, MapIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { isScreenPath } from "@/lib/screen/panel-path";

import { TopBar } from "./screen/top-bar";

/** A way back into the map screen, shaped like the map picker in its bar. */
const NAV_LINK =
	"flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-3 font-bold font-label text-sm text-white outline-none hover:bg-white/20 focus-visible:ring-3 focus-visible:ring-moco-cyan/60";

/**
 * The top bar of the pages that are not the map screen (the
 * brand kit, and the account pages while accounts are on). The map screen
 * draws the same bar itself, with its search and map picker in it, so this
 * one stays out of its way there. Here the middle holds the two ways back
 * into the screen: the map, and the game database.
 *
 * `standIn`: the bar of a page shown in the screen's place at one of its
 * addresses (not found, an error). It is on exactly where the layout's is
 * off, so a page never gets two bars or none.
 */
export default function Header({ standIn = false }: { standIn?: boolean }) {
	const pathname = usePathname();
	if (isScreenPath(pathname) !== standIn) {
		return null;
	}
	return (
		<TopBar>
			<nav aria-label="Megacharged" className="flex min-w-0 gap-1.5">
				<Link className={NAV_LINK} href="/">
					<MapIcon aria-hidden="true" className="size-4 stroke-[2.5]" />
					Map
				</Link>
				<Link className={NAV_LINK} href="/db">
					<LayoutGridIcon aria-hidden="true" className="size-4 stroke-[2.5]" />
					Browse
				</Link>
			</nav>
		</TopBar>
	);
}
