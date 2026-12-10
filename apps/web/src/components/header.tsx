"use client";

import { usePathname } from "next/navigation";

import { isScreenPath } from "@/lib/screen/panel-path";

import { TopBar } from "./screen/top-bar";

/**
 * The top bar of the pages that are not the map screen (leaderboards, the
 * brand kit, and the account pages while accounts are on). The map screen
 * draws the same bar itself, with its search and map picker in it, so this
 * one stays out of its way there.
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
	return <TopBar />;
}
