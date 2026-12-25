"use client";

import type { ReactNode } from "react";
import { Skeleton } from "skullet/react";

/**
 * The drawn part of a loading shape (loading-shape.tsx): Skullet lays the
 * children out unseen and draws a bar over each line of text and a block over
 * each picture. It is its own file so its code stays out of the page's first
 * script.
 */
export default function DrawnShape({ children }: { children?: ReactNode }) {
	return <Skeleton loading>{children}</Skeleton>;
}
