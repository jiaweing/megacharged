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

const links = [
	{ label: "Map", to: "/" },
	{ label: "Database", to: "/db" },
	{ label: "Bosses", to: "/db/bosses" },
	{ label: "Patches", to: "/patches" },
	{ label: "AI Chat", to: "/ai" },
] as const;

/** The longest link that matches wins, so /db/bosses lights Bosses, not Database. */
function useActiveLink(): string | undefined {
	const pathname = usePathname();
	const [best] = links
		.filter((l) =>
			l.to === "/" ? pathname === "/" : pathname.startsWith(l.to)
		)
		.sort((a, b) => b.to.length - a.to.length);
	return best?.to;
}

function NavLinks({ className }: { className?: string }) {
	const current = useActiveLink();

	return (
		<nav aria-label="Main" className={cn("flex items-center gap-1", className)}>
			{links.map(({ to, label }) => {
				const active = current === to;
				return (
					<Link
						aria-current={active ? "page" : undefined}
						className={cn(
							"relative whitespace-nowrap rounded-lg px-3 py-2 font-black font-heading text-sm uppercase tracking-wide outline-none transition-colors focus-visible:ring-3 focus-visible:ring-moco-mint/60",
							active
								? "text-moco-mint"
								: "text-white/75 hover:bg-white/10 hover:text-white"
						)}
						href={to}
						key={to}
					>
						{label}
						{active ? (
							<span
								aria-hidden="true"
								className="absolute inset-x-3 -bottom-0.5 h-1 -skew-x-[24deg] bg-moco-mint"
							/>
						) : null}
					</Link>
				);
			})}
		</nav>
	);
}

/** The same links behind one button, so the header stays one row on a phone. */
function NavMenu({ className }: { className?: string }) {
	const current = useActiveLink();
	const router = useRouter();

	return (
		<div className={className}>
			<DropdownMenu>
				<DropdownMenuTrigger
					render={
						<Button
							className="text-white hover:bg-white/15 hover:text-white aria-expanded:bg-white/15 aria-expanded:text-white"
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

export default function Header() {
	return (
		<header className="sticky top-0 z-40 bg-moco-black text-white">
			<div className="flex h-16 w-full items-center justify-between gap-3 px-3 md:px-5">
				<div className="flex min-w-0 items-center gap-1 md:gap-6">
					<NavMenu className="md:hidden" />
					<Link
						aria-label="mocodb home"
						className="rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-moco-mint/60"
						href="/"
					>
						<Wordmark onDark />
					</Link>
					<NavLinks className="hidden md:flex" />
				</div>
				<div className="flex items-center gap-2">
					<ModeToggle />
					<UserMenu />
				</div>
			</div>
		</header>
	);
}
