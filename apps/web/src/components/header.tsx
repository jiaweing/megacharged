"use client";
import { Button } from "@mocodb/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@mocodb/ui/components/dropdown-menu";
import { Wordmark } from "@mocodb/ui/components/wordmark";
import { cn } from "@mocodb/ui/lib/utils";
import { MenuIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

import { ModeToggle } from "./mode-toggle";
import UserMenu from "./user-menu";

const LINKS = [
	{ label: "Map", to: "/" },
	{ label: "Database", to: "/db" },
	{ label: "Bosses", to: "/db/bosses" },
	{ label: "Patches", to: "/patches" },
] as const;

type NavLink = (typeof LINKS)[number];

/** Patches is in the nav only while there are patch notes to open (see hasPatchHistory). */
export const navLinks = (patches: boolean): readonly NavLink[] =>
	patches ? LINKS : LINKS.filter((link) => link.to !== "/patches");

/* The nav is the game's tab row (shop_tab in ui.sc): slanted plates, pale
   cyan for the page you are on, dark purple for the rest. */

/** The longest link that matches wins, so /db/bosses lights Bosses, not Database. */
function useActiveLink(links: readonly NavLink[]): string | undefined {
	const pathname = usePathname();
	const [best] = links
		.filter((l) =>
			l.to === "/" ? pathname === "/" : pathname.startsWith(l.to)
		)
		.sort((a, b) => b.to.length - a.to.length);
	return best?.to;
}

interface NavProps {
	className?: string;
	links: readonly NavLink[];
}

function NavLinks({ className, links }: NavProps) {
	const current = useActiveLink(links);

	return (
		<nav
			aria-label="Main"
			className={cn("flex items-center gap-1.5", className)}
		>
			{links.map(({ to, label }) => {
				const active = current === to;
				return (
					<Link
						aria-current={active ? "page" : undefined}
						className={cn(
							"moco-slab whitespace-nowrap px-4 py-2 font-black font-heading text-sm uppercase tracking-wide outline-none [--slab-skew:-12deg] focus-visible:ring-3 focus-visible:ring-moco-cyan/60",
							active
								? "text-moco-plate-ink [--slab-lip:var(--moco-plate-lip)] [--slab:var(--moco-plate)]"
								: "text-[#9fe6fb] [--slab-depth:0px] [--slab:var(--moco-tab-off)] hover:text-white hover:[--slab:#45307a]"
						)}
						href={to}
						key={to}
					>
						{label}
					</Link>
				);
			})}
		</nav>
	);
}

/** The same links behind one button, so the header stays one row on a phone. */
function NavMenu({ className, links }: NavProps) {
	const current = useActiveLink(links);
	const router = useRouter();

	return (
		<div className={className}>
			<DropdownMenu>
				<DropdownMenuTrigger
					render={
						<Button
							className="text-white hover:text-white aria-expanded:text-white hover:[--slab:rgb(255_255_255/15%)] aria-expanded:[--slab:rgb(255_255_255/15%)]"
							size="icon"
							variant="ghost"
						/>
					}
				>
					<MenuIcon className="size-5" />
					<span className="sr-only">Menu</span>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="start" className="min-w-44">
					{links.map(({ to, label }) => (
						<DropdownMenuItem
							className={cn(
								"font-black font-heading text-sm uppercase tracking-wide",
								current === to && "text-heading-accent"
							)}
							key={to}
							onClick={() => router.push(to)}
						>
							{label}
						</DropdownMenuItem>
					))}
				</DropdownMenuContent>
			</DropdownMenu>
		</div>
	);
}

export default function Header({ patches }: { patches: boolean }) {
	const links = navLinks(patches);

	return (
		<header className="sticky top-0 z-40 bg-moco-night text-white">
			<div className="flex h-16 w-full items-center justify-between gap-3 px-3 md:px-5">
				<div className="flex min-w-0 items-center gap-1 md:gap-6">
					<NavMenu className="md:hidden" links={links} />
					<Link
						aria-label="mocodb home"
						className="rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-moco-cyan/60"
						href="/"
					>
						<Wordmark onDark />
					</Link>
					<NavLinks className="hidden md:flex" links={links} />
				</div>
				<div className="flex items-center gap-2">
					<ModeToggle />
					<UserMenu />
				</div>
			</div>
		</header>
	);
}
