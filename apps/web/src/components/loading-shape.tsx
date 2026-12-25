"use client";

import { cn } from "@mocodb/ui/lib/utils";
import {
	createContext,
	lazy,
	type ReactNode,
	Suspense,
	useContext,
} from "react";

/**
 * What stands in for content on its way: the content's own parts, filled
 * with stand-in words nobody ever sees, drawn over as grey bars and blocks
 * by Skullet. The parts give the exact space the content will take, so
 * nothing moves when it is here.
 */

const InShape = createContext(false);

/** Is this part drawn as a loading shape? Then a picture is a `ShapeBox`, not a file. */
export const useInShape = (): boolean => useContext(InShape);

/** The room of a picture in a loading shape; `className` gives its size. */
export function ShapeBox({ className }: { className?: string }) {
	return (
		<span
			className={cn("block shrink-0 overflow-hidden", className)}
			skullet-block=""
		/>
	);
}

/** The parts with only their surfaces to see: before Skullet is here, or without it. */
function PlainShape({ children }: { children?: ReactNode }) {
	return (
		<div className="select-none **:text-transparent! [&_img]:invisible [&_svg]:invisible">
			{children}
		</div>
	);
}

/** Fetched with the panels' code (map/panel-parts.tsx); a failed fetch leaves the plain shape. */
const DrawnShape = lazy(() =>
	import("./drawn-shape").catch(() => ({ default: PlainShape }))
);

export function LoadingShape({
	children,
	className,
	label,
}: {
	/** The real parts with stand-in words. Never read out and out of reach. */
	children: ReactNode;
	/** Layout around the parts, as the content has it. */
	className?: string;
	/** What is loading, for screen readers: "Loading the weapons." */
	label: string;
}) {
	const parts = <div className={className}>{children}</div>;
	return (
		<div className="relative">
			<span aria-live="polite" className="sr-only">
				{label}
			</span>
			<div aria-busy="true" aria-hidden="true" data-loading-shape="" inert>
				<InShape value={true}>
					<Suspense fallback={<PlainShape>{parts}</PlainShape>}>
						<DrawnShape>{parts}</DrawnShape>
					</Suspense>
				</InShape>
			</div>
		</div>
	);
}
