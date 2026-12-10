"use client";

import { useEffect } from "react";

import {
	createTypingTracker,
	type LinkClick,
	servedBuild,
	startVersionWatch,
	type TypedField,
	VERSION_PATH,
	type WatchEnv,
} from "@/lib/version-watch";

async function fetchBuild(): Promise<string | null> {
	const response = await fetch(`${VERSION_PATH}?t=${Date.now()}`, {
		cache: "no-store",
		headers: { accept: "application/json" },
	});
	if (!response.ok) {
		return null;
	}
	return servedBuild(await response.json());
}

function readClick(event: unknown): LinkClick {
	const click = event as MouseEvent;
	const target = click.target as Element | null;
	const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null;
	return {
		altKey: click.altKey,
		button: click.button,
		ctrlKey: click.ctrlKey,
		defaultPrevented: click.defaultPrevented,
		link: anchor
			? {
					download: anchor.hasAttribute("download"),
					href: anchor.href,
					target: anchor.target,
				}
			: null,
		metaKey: click.metaKey,
		shiftKey: click.shiftKey,
	};
}

/** Watches for a new deploy while the tab is open. Renders nothing. */
export default function VersionWatchClient({ build }: { build: string }) {
	useEffect(() => {
		const typing = createTypingTracker();
		const onInput = (event: Event) => {
			typing.note(event.target as TypedField | null);
		};
		document.addEventListener("input", onInput, true);

		const env: WatchEnv = {
			clearInterval: (id) => window.clearInterval(id as number),
			fetchBuild,
			hasTypedText: () => typing.hasText(),
			isHidden: () => document.visibilityState === "hidden",
			listen: (where, type, listener, capture) => {
				const target = where === "document" ? document : window;
				target.addEventListener(type, listener, capture);
				return () => target.removeEventListener(type, listener, capture);
			},
			load: (href) => window.location.assign(href),
			now: () => Date.now(),
			readClick,
			reload: () => window.location.reload(),
			setInterval: (handler, ms) => window.setInterval(handler, ms),
			/* Read on use: some private modes throw on sessionStorage itself. */
			storage: {
				getItem: (key) => window.sessionStorage.getItem(key),
				setItem: (key, value) => window.sessionStorage.setItem(key, value),
			},
			url: () => window.location.href,
		};
		const stop = startVersionWatch(build, env);
		return () => {
			stop();
			document.removeEventListener("input", onInput, true);
		};
	}, [build]);

	return null;
}
