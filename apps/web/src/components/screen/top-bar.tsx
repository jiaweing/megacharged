"use client";

import { Wordmark } from "@mocodb/ui/components/wordmark";
import { cn } from "@mocodb/ui/lib/utils";
import dynamic from "next/dynamic";
import Link from "next/link";
import type { ReactNode } from "react";

import { ModeToggle } from "@/components/mode-toggle";
import { SignInLink } from "@/components/sign-in-link";
import { ACCOUNTS_ENABLED } from "@/lib/features";

import { GitHubButton } from "./github-button";

/**
 * The account menu, loaded only when it shows: while accounts are off
 * (lib/features.ts) no page loads it or the auth library behind it. That
 * library reads its settings as it loads and throws in a browser that has a
 * `Deno` global without `Deno.env`, which put the error screen over whole
 * pages (issue #40). Should it fail to load, the bar shows a plain Sign In
 * link instead.
 */
const UserMenu = dynamic(() =>
	import("@/components/user-menu").catch(() => ({ default: SignInLink }))
);

/**
 * The one row on top of every screen, as a rounded island: our mark, then
 * whatever the screen puts in the middle (the map screen: the search and the
 * map picker), then the link to the source code (tablet width up), the theme
 * switch, at every width, and the account. 48 px high at every
 * width, 8 px from the edges on a phone and 12 px on a desktop.
 *
 * `floating`: the map screen's bar, laid over the map with the map showing
 * around it; fits, zooms and reveals keep clear of it (SIDE_CLEAR in
 * components/map/stage-fit.ts). Every other page's bar sticks to the top as
 * the page scrolls under it.
 */
export function TopBar({
	children,
	className,
	floating = false,
}: {
	children?: ReactNode;
	className?: string;
	floating?: boolean;
}) {
	return (
		<header
			className={cn(
				"pointer-events-none top-0 z-40 px-2 pt-2 text-white lg:px-3 lg:pt-3",
				floating ? "absolute inset-x-0" : "sticky",
				className
			)}
		>
			<div
				className="moco-island moco-island-night pointer-events-auto flex h-12 w-full items-center gap-2 rounded-full px-2 md:gap-3"
				data-map-side-clear={floating ? "top" : undefined}
			>
				<Link
					aria-label="Megacharged, the map"
					className="shrink-0 rounded-lg pl-0.5 outline-none focus-visible:ring-3 focus-visible:ring-moco-cyan/60 md:pl-1.5"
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
					<GitHubButton />
					<ModeToggle />
					{ACCOUNTS_ENABLED ? <UserMenu /> : null}
				</div>
			</div>
		</header>
	);
}
