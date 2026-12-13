/*
 * Download Button, from beUI (https://beui.dev/micro-interactions/download-button),
 * adapted for Megacharged: the site's theme colours, fonts and focus ring,
 * three sizes, no sound and no demo fill (a download is required), and a done
 * state that can say "Download started" when the browser took the download.
 *
 * MIT License
 *
 * Copyright (c) 2026 Saurabh Chauhan
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
"use client";

import { TextMorph } from "@mocodb/ui/components/text-morph";
import { cn } from "@mocodb/ui/lib/utils";
import {
	AnimatePresence,
	type AnimationPlaybackControls,
	animate,
	type HTMLMotionProps,
	motion,
	useMotionTemplate,
	useMotionValue,
	useReducedMotion,
	useSpring,
	useTransform,
} from "motion/react";
import { useEffect, useRef, useState } from "react";

export const downloadButtonMessages = {
	download: "Download",
	downloaded: "Downloaded",
	downloading: "Downloading",
	progress: "Download progress",
	started: "Download started",
};

export type DownloadButtonMessages = typeof downloadButtonMessages;

/**
 * How a download ended: "saved" when the page read the file and saved it,
 * "started" when it was handed to the browser's own download.
 */
export type DownloadOutcome = "saved" | "started";

type Phase = "idle" | "downloading" | "done";

export type DownloadButtonSize = "sm" | "default" | "lg";

export interface DownloadButtonProps
	extends Omit<HTMLMotionProps<"button">, "children" | "onChange"> {
	/** Override any built-in string. */
	labels?: Partial<DownloadButtonMessages>;
	/**
	 * Runs the download. Call `report` with real progress from 0 to 1 as bytes
	 * arrive (never a made-up value), and settle when it is done. Resolve with
	 * "started" when the browser took the download over, so the done state
	 * says so. A rejection puts the button back as it was.
	 */
	onDownload: (
		report: (progress: number) => void
	) => Promise<DownloadOutcome | undefined> | DownloadOutcome | undefined;
	/**
	 * sm: a small button whose label is the file, and which shows only the
	 * percentage while it works. default and lg: the label, then the
	 * percentage beside "Downloading".
	 */
	size?: DownloadButtonSize;
}

// The pill, and the round badge it folds into when the download is done.
const SIZES: Record<
	DownloadButtonSize,
	{ box: string; icon: string; round: number; wide: number }
> = {
	default: { box: "h-10 text-sm gap-2 px-4", icon: "size-4", round: 40, wide: 200 },
	lg: { box: "h-12 text-base gap-2 px-5", icon: "size-5", round: 48, wide: 256 },
	sm: { box: "h-8 text-xs gap-1.5 px-2.5", icon: "size-3.5", round: 32, wide: 108 },
};
// The badge holds this long before it opens back into the button.
const DONE_MS = 1300;
// One stripe period, in px: the stripe layer slides this far per loop.
const STRIPE = 16;

const EASE_OUT = [0.16, 1, 0.3, 1] as const;
const EASE_IN = [0.55, 0, 1, 0.45] as const;
const SPRING_PRESS = {
	damping: 30,
	mass: 0.6,
	stiffness: 500,
	type: "spring",
} as const;
const SPRING_SWAP = {
	damping: 30,
	mass: 0.55,
	stiffness: 460,
	type: "spring",
} as const;
// Critically damped, so the fill follows progress and never rebounds.
const SPRING_GLIDE = { damping: 50, mass: 0.5, stiffness: 700 } as const;
const EXIT = { duration: 0.14, ease: EASE_OUT } as const;
const FADE = { duration: 0.16, ease: EASE_OUT } as const;
// The check pops in a beat after the pill has folded.
const DRAW = { delay: 0.22, duration: 0.32, ease: EASE_OUT } as const;
const POP = { ...SPRING_PRESS, delay: 0.18 } as const;
// While it works, an arrow keeps dropping into the tray.
const DROP = {
	duration: 0.9,
	ease: EASE_IN,
	repeat: Number.POSITIVE_INFINITY,
} as const;
// The stripes drift evenly; easing would make them pulse.
const DRIFT = {
	duration: 0.7,
	ease: "linear",
	repeat: Number.POSITIVE_INFINITY,
} as const;

/**
 * A download where the whole button is the progress bar. The site's orange
 * sweeps across the pill as the file arrives, with a bright leading edge and
 * drifting stripes, and the label turns white exactly where the fill passes.
 * When it is done the pill folds into a round badge where a check pops in,
 * then opens back into the button. With reduced motion the stripes and arrow
 * stay still, the fill tracks progress without easing and the fold is instant.
 */
export function DownloadButton({
	"aria-label": ariaLabel,
	className,
	labels,
	onClick,
	onDownload,
	size = "default",
	...rest
}: DownloadButtonProps) {
	const t = { ...downloadButtonMessages, ...labels };
	const box = SIZES[size];
	const compact = size === "sm";
	// The server cannot know the reduced motion setting, so the first render
	// in the browser draws the motion version too and the page hydrates
	// cleanly; the setting applies right after, before any download starts.
	const prefersReduced = Boolean(useReducedMotion());
	const [hydrated, setHydrated] = useState(false);
	useEffect(() => setHydrated(true), []);
	const reduce = hydrated && prefersReduced;
	const [phase, setPhase] = useState<Phase>("idle");
	const [outcome, setOutcome] = useState<DownloadOutcome>("saved");
	const [percent, setPercent] = useState(0);

	// Progress drives one value; a critically damped spring smooths uneven
	// reports into a steady sweep, and the clip and the edge both read it.
	const target = useMotionValue(0);
	const smooth = useSpring(target, SPRING_GLIDE);
	const progress = reduce ? target : smooth;
	const right = useTransform(progress, (value) => `${(1 - value) * 100}%`);
	const clip = useMotionTemplate`inset(0 ${right} 0 0)`;
	// The leading edge rides the fill: a full-width layer whose right edge
	// sits at the progress, moved by transform only.
	const edgeX = useTransform(progress, (value) => `${(value - 1) * 100}%`);
	const fillOpacity = useMotionValue(0);
	const drainRef = useRef<AnimationPlaybackControls | null>(null);

	const report = (value: number) => {
		const clamped = Math.min(1, Math.max(0, value));
		target.set(clamped);
		setPercent(Math.round(clamped * 100));
	};

	const reset = () => {
		target.jump(0);
		smooth.jump(0);
		setPercent(0);
	};

	// Done: hold the badge, then open back into the button as the colour
	// drains, and reset the fill under it once it is gone.
	useEffect(() => {
		if (phase !== "done") {
			return;
		}
		const id = setTimeout(() => {
			setPhase("idle");
			const drain = animate(fillOpacity, 0, { duration: 0.3, ease: EASE_OUT });
			drainRef.current = drain;
			drain.then(() => {
				if (drainRef.current !== drain) {
					return;
				}
				drainRef.current = null;
				target.jump(0);
				smooth.jump(0);
				setPercent(0);
			});
		}, DONE_MS);
		return () => clearTimeout(id);
	}, [phase, fillOpacity, target, smooth]);

	const start = async () => {
		// A press during the drain stops it, so it cannot pull the new fill to 0.
		drainRef.current?.stop();
		drainRef.current = null;
		reset();
		fillOpacity.set(1);
		setPhase("downloading");
		let ended: DownloadOutcome | undefined;
		try {
			ended = await onDownload(report);
		} catch {
			fillOpacity.set(0);
			reset();
			setPhase("idle");
			return;
		}
		setOutcome(ended ?? "saved");
		report(1);
		setPhase("done");
	};

	const instant = { duration: 0 };
	const done = phase === "done";
	const doneLabel = outcome === "started" ? t.started : t.downloaded;
	const label = phase === "downloading" ? t.downloading : t.download;

	// The content is drawn twice, identically: in ink on the button, and in
	// white on the fill, clipped to the progress. Where the fill has reached,
	// you see the white copy.
	const content = (onFill: boolean) => (
		<motion.span
			animate={{ opacity: done ? 0 : 1, scale: done && !reduce ? 0.9 : 1 }}
			aria-hidden={onFill || undefined}
			className={cn(
				"flex items-center justify-center whitespace-nowrap",
				compact ? "gap-1.5" : "gap-2"
			)}
			initial={false}
			transition={done ? FADE : { ...FADE, delay: 0.12 }}
		>
			<svg
				aria-hidden="true"
				className={cn("shrink-0 overflow-hidden", box.icon)}
				fill="none"
				stroke="currentColor"
				strokeLinecap="round"
				strokeLinejoin="round"
				strokeWidth={2.75}
				viewBox="0 0 24 24"
			>
				<path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
				<motion.g
					animate={
						phase === "downloading" && !reduce
							? { opacity: [0, 1, 0], y: [-12, 0, 3] }
							: { opacity: 1, y: 0 }
					}
					initial={false}
					transition={
						phase === "downloading" && !reduce
							? { ...DROP, times: [0, 0.6, 1] }
							: SPRING_PRESS
					}
				>
					<path d="M12 3v11" />
					<path d="M7.5 9.5L12 14l4.5-4.5" />
				</motion.g>
			</svg>
			<span className="inline-flex items-center gap-1">
				{compact && phase === "downloading" ? null : (
					<TextMorph>{label}</TextMorph>
				)}
				{phase === "downloading" ? (
					// A fixed slot, so the label never shifts as the number grows.
					<motion.span
						animate={{ opacity: 1 }}
						className="inline-block w-[4ch] text-left tabular-nums"
						initial={{ opacity: 0 }}
						transition={FADE}
					>
						{percent}%
					</motion.span>
				) : null}
			</span>
		</motion.span>
	);

	return (
		<>
			<motion.button
				animate={{ width: done ? box.round : box.wide }}
				aria-busy={phase === "downloading" || undefined}
				aria-label={done ? doneLabel : ariaLabel}
				className={cn(
					"relative isolate inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full border-0 bg-secondary font-black font-heading text-secondary-foreground uppercase tracking-wide shadow-[0_2px_0_var(--secondary-lip)] outline-none transition-[filter] duration-200 motion-reduce:transition-none",
					"focus-visible:ring-3 focus-visible:ring-ring/60",
					"disabled:pointer-events-none disabled:opacity-50",
					phase === "idle" && "hover:brightness-105",
					box.box,
					className
				)}
				initial={false}
				onClick={(event) => {
					onClick?.(event);
					if (event.defaultPrevented || phase !== "idle") {
						return;
					}
					start();
				}}
				title={done ? doneLabel : undefined}
				// Folds into a round badge when done, and opens back out after.
				transition={{
					scale: SPRING_PRESS,
					width: reduce ? instant : SPRING_SWAP,
				}}
				type="button"
				whileTap={reduce || phase !== "idle" ? undefined : { scale: 0.96 }}
				{...rest}
			>
				{content(false)}

				{/* The fill, clipped to the progress, with the white copy of the content on it. */}
				<motion.span
					aria-hidden="true"
					className="absolute inset-0 flex items-center justify-center overflow-hidden bg-primary text-primary-foreground"
					style={{ clipPath: clip, opacity: fillOpacity }}
				>
					{/* Fine stripes drifting through the fill while it works. */}
					{reduce ? null : (
						<motion.span
							animate={
								phase === "downloading"
									? { opacity: 1, x: [0, -STRIPE] }
									: { opacity: 0, x: 0 }
							}
							className="absolute inset-y-0 -right-4 -left-4"
							initial={false}
							style={{
								backgroundImage:
									"repeating-linear-gradient(-45deg, transparent 0 6px, color-mix(in oklab, currentColor 12%, transparent) 6px 8px)",
							}}
							transition={
								phase === "downloading" ? { opacity: FADE, x: DRIFT } : FADE
							}
						/>
					)}
					{/* The bright leading edge, riding the front of the fill. */}
					<motion.span className="absolute inset-0" style={{ x: edgeX }}>
						<motion.span
							animate={{ opacity: phase === "downloading" ? 1 : 0 }}
							className="absolute inset-y-0 right-0 w-10 bg-gradient-to-r from-transparent to-white/30"
							initial={false}
							transition={FADE}
						/>
					</motion.span>
					<span className="relative">{content(true)}</span>
				</motion.span>

				{/* The badge's check, popping in once the pill has folded. */}
				<AnimatePresence>
					{done ? (
						<motion.svg
							animate={{ opacity: 1, scale: 1 }}
							aria-hidden="true"
							className={cn(
								"absolute text-primary-foreground",
								compact ? "size-4" : "size-5"
							)}
							exit={{ opacity: 0, scale: reduce ? 1 : 0.6, transition: EXIT }}
							fill="none"
							initial={{ opacity: 0, scale: reduce ? 1 : 0.4 }}
							key="check"
							stroke="currentColor"
							strokeLinecap="round"
							strokeLinejoin="round"
							strokeWidth={2.75}
							transition={{
								opacity: { ...FADE, delay: reduce ? 0 : 0.16 },
								scale: reduce ? instant : POP,
							}}
							viewBox="0 0 24 24"
						>
							<motion.path
								animate={{ pathLength: 1 }}
								d="M4.5 12.5l5 5L19.5 7"
								initial={{ pathLength: reduce ? 1 : 0 }}
								transition={reduce ? instant : DRAW}
							/>
						</motion.svg>
					) : null}
				</AnimatePresence>

				{phase === "downloading" ? (
					<span
						aria-label={t.progress}
						aria-valuemax={100}
						aria-valuemin={0}
						aria-valuenow={percent}
						className="sr-only"
						role="progressbar"
					/>
				) : null}
			</motion.button>
			<span aria-live="polite" className="sr-only">
				{done ? doneLabel : ""}
			</span>
		</>
	);
}
