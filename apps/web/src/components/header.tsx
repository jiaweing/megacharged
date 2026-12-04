"use client";
import { Wordmark } from "@mocodb/ui/components/wordmark";
import { cn } from "@mocodb/ui/lib/utils";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { ModeToggle } from "./mode-toggle";
import UserMenu from "./user-menu";

const links = [
	{ label: "Home", to: "/" },
	{ label: "Map", to: "/map" },
	{ label: "Database", to: "/db" },
	{ label: "Bosses", to: "/db/bosses" },
	{ label: "AI Chat", to: "/ai" },
] as const;

function NavLinks({ className }: { className?: string }) {
	const pathname = usePathname();

	return (
		<nav aria-label="Main" className={cn("flex items-center gap-1", className)}>
			{links.map(({ to, label }) => {
				// The longest link that matches wins, so /db/bosses lights Bosses, not Database.
				const [best] = links
					.filter((l) =>
						l.to === "/" ? pathname === "/" : pathname.startsWith(l.to)
					)
					.sort((a, b) => b.to.length - a.to.length);
				const active = best?.to === to;
				return (
					<Link
						aria-current={active ? "page" : undefined}
						className={cn(
							"relative whitespace-nowrap rounded-lg px-2 py-2 font-black font-heading text-[0.8125rem] uppercase tracking-wide outline-none transition-colors focus-visible:ring-3 focus-visible:ring-moco-mint/60 md:px-3 md:text-sm",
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

export default function Header() {
	return (
		<header className="sticky top-0 z-40 bg-moco-black text-white">
			<div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 md:px-8">
				<div className="flex min-w-0 items-center gap-6">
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
			<div className="bg-moco-navy md:hidden">
				<NavLinks className="mx-auto w-full max-w-6xl overflow-x-auto px-2 py-1" />
			</div>
		</header>
	);
}
