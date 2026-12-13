"use client";

import { ThemeProvider as NextThemesProvider, useTheme } from "next-themes";
import { type ComponentProps, useEffect } from "react";

/** next-themes keeps the reader's pick under this localStorage key. */
const THEME_KEY = "theme";

export function ThemeProvider({
	children,
	...props
}: ComponentProps<typeof NextThemesProvider>) {
	return (
		<NextThemesProvider {...props}>
			<ThemeResync storageKey={props.storageKey ?? THEME_KEY} />
			{children}
		</NextThemesProvider>
	);
}

/**
 * Back or Forward can bring a page out of the browser's back-forward cache
 * with the theme it had when it was left. A pick made meanwhile on another
 * page (or tab) is in storage, so take it from there.
 */
function ThemeResync({ storageKey }: { storageKey: string }) {
	const { setTheme, theme } = useTheme();
	useEffect(() => {
		const onShow = (event: PageTransitionEvent) => {
			if (!event.persisted) {
				return;
			}
			let stored: string | null = null;
			try {
				stored = window.localStorage.getItem(storageKey);
			} catch {
				return;
			}
			if (stored && stored !== theme) {
				setTheme(stored);
			}
		};
		window.addEventListener("pageshow", onShow);
		return () => window.removeEventListener("pageshow", onShow);
	}, [setTheme, storageKey, theme]);
	return null;
}
