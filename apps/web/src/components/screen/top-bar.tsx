"use client";

import { Wordmark } from "@mocodb/ui/components/wordmark";
import { cn } from "@mocodb/ui/lib/utils";
import Link from "next/link";
import type { ReactNode } from "react";

import { ModeToggle } from "@/components/mode-toggle";
import UserMenu from "@/components/user-menu";
import { ACCOUNTS_ENABLED } from "@/lib/features";

/**
 * The one row on top of every screen: our mark, then whatever the screen
 * puts in the middle (the map screen: the search and the map picker), then
 * the theme switch and the account. 48 px high at every width.
 */
export function TopBar({
	children,
	className,
}: {
	children?: ReactNode;
	className?: string;
}) {
	return (
		<header
			className={cn("sticky top-0 z-40 bg-moco-night text-white", className)}
		>
			<div className="flex h-12 w-full items-center gap-2 px-2.5 md:gap-3 md:px-4">
				<Link
					aria-label="Megacharged, the map"
					className="shrink-0 rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-moco-cyan/60"
					href="/"
				>
					<Wordmark
						className={cn(
							"text-lg [&_svg]:size-7",
							children && "max-md:[&>span]:hidden"
						)}
						onDark
					/>
				</Link>
				<div className="flex min-w-0 flex-1 items-center gap-2 md:gap-3">
					{children}
				</div>
				<div className="flex shrink-0 items-center gap-1.5">
					<span className={cn(children && "max-md:hidden")}>
						<ModeToggle />
					</span>
					{ACCOUNTS_ENABLED ? <UserMenu /> : null}
				</div>
			</div>
		</header>
	);
}
