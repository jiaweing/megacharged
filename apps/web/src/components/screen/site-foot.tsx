"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { isScreenPath } from "@/lib/screen/panel-path";

/**
 * The page footer, on every page but the map screen: that one fills the
 * window and carries the fan notice inside its panel and its sheets.
 */
export function SiteFoot({ children }: { children: ReactNode }) {
	const pathname = usePathname();
	return isScreenPath(pathname) ? null : children;
}
