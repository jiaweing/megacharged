"use client";

import { usePathname } from "next/navigation";

import { isScreenPath } from "@/lib/screen/panel-path";

import { TopBar } from "./screen/top-bar";

/**
 * The top bar of the pages that are not the map screen (sign in, account,
 * checkout). The map screen draws the same bar itself, with its search and
 * map picker in it, so this one stays out of its way there.
 */
export default function Header() {
	const pathname = usePathname();
	if (isScreenPath(pathname)) {
		return null;
	}
	return <TopBar />;
}
