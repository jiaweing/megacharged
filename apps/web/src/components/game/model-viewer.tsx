"use client";

import { cn } from "@mocodb/ui/lib/utils";
import { Rotate3dIcon } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

import type { MountedScene } from "./model-scene";

/**
 * The 3D model of a monster or boss in the page hero. The picture passed as
 * `children` shows first and stays when 3D is not a good idea: no WebGL, a
 * phone with little memory, data saver on, or the model fails to load.
 * three.js and the model are fetched only once the tile is near the screen.
 */

/** navigator.deviceMemory in GB; below this the picture stays. */
const MIN_DEVICE_MEMORY = 2;
const NEAR_SCREEN = "200px";

type Status = "picture" | "loading" | "ready";

function canShow3d(): boolean {
	const nav = navigator as Navigator & {
		connection?: { saveData?: boolean };
		deviceMemory?: number;
	};
	if (nav.connection?.saveData) {
		return false;
	}
	if (nav.deviceMemory !== undefined && nav.deviceMemory < MIN_DEVICE_MEMORY) {
		return false;
	}
	try {
		const canvas = document.createElement("canvas");
		return Boolean(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
	} catch {
		return false;
	}
}

export function ModelViewer({
	children,
	className,
	name,
	url,
}: {
	/** The picture shown while loading and when 3D is off. */
	children: ReactNode;
	className?: string;
	/** Name of the creature, for the label. */
	name: string;
	/** Absolute URL of the glb. */
	url: string;
}) {
	const host = useRef<HTMLDivElement>(null);
	const [status, setStatus] = useState<Status>("picture");

	useEffect(() => {
		const element = host.current;
		if (!(element && canShow3d())) {
			return;
		}
		let mounted: MountedScene | undefined;
		let cancelled = false;
		let started = false;
		const motion = !window.matchMedia("(prefers-reduced-motion: reduce)")
			.matches;
		const start = async () => {
			started = true;
			setStatus("loading");
			try {
				const { mountModel } = await import("./model-scene");
				const scene = await mountModel(element, url, { motion });
				if (cancelled) {
					scene.dispose();
					return;
				}
				mounted = scene;
				setStatus("ready");
			} catch {
				if (!cancelled) {
					setStatus("picture");
				}
			}
		};
		const watcher = new IntersectionObserver(
			([entry]) => {
				const visible = Boolean(entry?.isIntersecting);
				if (visible && !started) {
					start();
				}
				mounted?.setVisible(visible);
			},
			{ rootMargin: NEAR_SCREEN }
		);
		watcher.observe(element);
		return () => {
			cancelled = true;
			watcher.disconnect();
			mounted?.dispose();
		};
	}, [url]);

	return (
		<figure
			aria-label={`3D model of ${name}. Drag to turn it, scroll or pinch to zoom.`}
			className={cn(
				"relative isolate overflow-hidden rounded-2xl bg-moco-night shadow-[inset_0_-4px_0_rgb(0_0_0/35%)]",
				className
			)}
		>
			<div
				aria-hidden={status !== "ready"}
				className={cn(
					"absolute inset-0 flex items-center justify-center transition-opacity duration-300 motion-reduce:transition-none",
					status === "ready" ? "opacity-0" : "opacity-100"
				)}
			>
				{children}
			</div>
			<div
				className={cn(
					"absolute inset-0 cursor-grab active:cursor-grabbing",
					status === "ready" ? "opacity-100" : "pointer-events-none opacity-0"
				)}
				ref={host}
			/>
			{status === "loading" ? (
				<span className="absolute inset-x-0 bottom-3 text-center font-black font-heading text-white/60 text-xs uppercase tracking-wide">
					Loading 3D
				</span>
			) : null}
			{status === "ready" ? (
				<figcaption className="pointer-events-none absolute bottom-3 left-3 inline-flex items-center gap-1.5 font-black font-heading text-white/60 text-xs uppercase tracking-wide">
					<Rotate3dIcon aria-hidden="true" className="size-4" />
					Drag to turn
				</figcaption>
			) : null}
		</figure>
	);
}
