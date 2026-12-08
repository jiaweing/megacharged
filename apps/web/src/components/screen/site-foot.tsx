"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { isScreenPath } from "@/lib/screen/panel-path";

/**
 * The page footer, on every page but the map screen: that one fills the
 * window and carries the fan notice inside its panel and its sheets.
 *
 * `standIn`: the footer of a page shown in the screen's place at one of its
 * addresses (see Header), on exactly where the layout's is off.
 */
export function SiteFoot({
	children,
	standIn = false,
}: {
	children: ReactNode;
	standIn?: boolean;
}) {
	const pathname = usePathname();
	return isScreenPath(pathname) === standIn ? children : null;
}
