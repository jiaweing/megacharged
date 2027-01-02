"use client";

import { Button } from "@mocodb/ui/components/button";
import { cn } from "@mocodb/ui/lib/utils";
import { Moon, Sun } from "lucide-react";
import type { ComponentProps } from "react";

import { useLatePart } from "@/lib/use-late-part";

/** The theme switch's button, before and after its menu is there. */
export function ModeButton({
	className,
	...props
}: Omit<ComponentProps<typeof Button>, "className"> & { className?: string }) {
	return (
		<Button
			className={cn(
				"text-white hover:text-white aria-expanded:text-white hover:[--slab:rgb(255_255_255/15%)] aria-expanded:[--slab:rgb(255_255_255/15%)]",
				className
			)}
			size="icon"
			variant="ghost"
			{...props}
		>
			<Sun className="size-5 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
			<Moon className="absolute size-5 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
			<span className="sr-only">Toggle theme</span>
		</Button>
	);
}

const loadMenu = () => import("./mode-menu").then((parts) => parts.ModeMenu);

/**
 * The theme switch. Its menu, with the menu library behind it, is not in the
 * page's first script: this button stands in for the menu's own until the
 * first press.
 */
export function ModeToggle() {
	const [Menu, bringMenu] = useLatePart(loadMenu);
	if (Menu) {
		return <Menu />;
	}
	return (
		<ModeButton
			aria-expanded={false}
			aria-haspopup="menu"
			onClick={bringMenu}
			// The arrow keys open a menu too.
			onKeyDown={(event) => {
				if (event.key === "ArrowDown" || event.key === "ArrowUp") {
					event.preventDefault();
					bringMenu();
				}
			}}
		/>
	);
}
