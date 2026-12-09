import { cn } from "@mocodb/ui/lib/utils";
import { CheckIcon, XIcon } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

import {
	CLEAR_SPACE,
	logoVariant,
	MIN_LOGO_PX,
	MIN_MARK_PX,
	svgFile,
} from "@/lib/brand-kit";

import { GROUND, LogoPicture } from "./logo-tile";

const LOGO = logoVariant("logo-black");
const MARK = logoVariant("mark-black");

/** Height the logo is drawn at in the clear space picture, in pixels. */
const SHOWN_HEIGHT = 56;
const CLEAR_PX = SHOWN_HEIGHT * CLEAR_SPACE;

const PANEL =
	"flex flex-col overflow-hidden rounded-2xl bg-card text-card-foreground shadow-[0_3px_0_var(--surface-lip)]";
const STAGE = cn("flex h-44 items-center justify-center px-4", GROUND.light);

function Note({ children, title }: { children: ReactNode; title: string }) {
	return (
		<div className="flex flex-col gap-1.5 p-4">
			<h3 className="text-xl">{title}</h3>
			<p className="font-medium text-muted-foreground text-sm/snug">
				{children}
			</p>
		</div>
	);
}

/** The logo inside the dashed line that marks the space to keep free. */
function ClearSpace() {
	return (
		<article className={PANEL}>
			<div className={STAGE}>
				<div
					className="rounded-sm outline-dashed outline-2 outline-moco-blue"
					style={{ padding: CLEAR_PX }}
				>
					<LogoPicture
						className="w-auto max-w-none"
						style={{ height: SHOWN_HEIGHT }}
						variant={LOGO}
					/>
				</div>
			</div>
			<Note title="Clear space">
				Keep at least half the mark&apos;s height free on every side, the dashed
				line here. No text, pictures or edges inside it.
			</Note>
		</article>
	);
}

/** The mark and the logo at the smallest sizes they stay readable at. */
function MinimumSize() {
	return (
		<article className={PANEL}>
			<div className={cn(STAGE, "gap-10")}>
				{[
					{ px: MIN_MARK_PX, variant: MARK },
					{ px: MIN_LOGO_PX, variant: LOGO },
				].map(({ px, variant }) => (
					<figure className="flex flex-col items-center gap-3" key={variant.id}>
						<LogoPicture
							className="h-auto max-w-none"
							style={{ width: px }}
							variant={variant}
						/>
						<figcaption className="font-bold font-label text-black/70 text-xs tabular-nums">
							{px} px
						</figcaption>
					</figure>
				))}
			</div>
			<Note title="Minimum size">
				The mark alone down to {MIN_MARK_PX} px. The logo with the wordmark down
				to {MIN_LOGO_PX} px wide. Below that, use the mark alone.
			</Note>
		</article>
	);
}

/** The orange of the site, which the logo must never be drawn in. */
const WRONG_INK = "#ff5331";

const maskOf = (href: string): CSSProperties => ({
	backgroundColor: WRONG_INK,
	maskImage: `url(${href})`,
	maskRepeat: "no-repeat",
	maskSize: "contain",
});

const DONTS: { id: string; label: string; picture: ReactNode }[] = [
	{
		id: "stretch",
		label: "Don't stretch or squash it",
		picture: (
			<LogoPicture
				className="h-10 w-48 max-w-none"
				style={{ objectFit: "fill" }}
				variant={LOGO}
			/>
		),
	},
	{
		id: "recolour",
		label: "Don't recolour it",
		picture: (
			<div
				aria-label="The mark in orange"
				className="size-16"
				role="img"
				style={maskOf(svgFile(MARK).href)}
			/>
		),
	},
	{
		id: "tilt",
		label: "Don't tilt or turn it",
		picture: <LogoPicture className="size-16 rotate-[18deg]" variant={MARK} />,
	},
	{
		id: "effects",
		label: "Don't add shadows or outlines",
		picture: (
			<LogoPicture
				className="size-16"
				style={{ filter: `drop-shadow(5px 5px 0 ${WRONG_INK})` }}
				variant={MARK}
			/>
		),
	},
];

const DOS = [
	"Use the files as they are. Scale them only with the width and height locked together.",
	"Black on light backgrounds, white on dark ones. Pick the one that stands out more.",
	"Use the full logo where the tile's own claws should stay white or black, and the one ink files for stamps, engraving and single colour print.",
	"When you write the name, write it as one word: Megacharged.",
];

const NEVER = [
	"Don't redraw the claws or retype the wordmark in another font.",
	"Don't put the logo on a busy picture or a background it fades into.",
	"Don't use it in a way that suggests Megacharged is official, or that Supercell endorses your product.",
];

/** The green tick of a thing to do, or the red cross of a thing not to. */
function RuleSign({ allowed }: { allowed: boolean }) {
	const Icon = allowed ? CheckIcon : XIcon;
	return (
		<span
			aria-hidden="true"
			className={cn(
				"mt-px flex size-5 shrink-0 items-center justify-center rounded-md text-white",
				allowed ? "bg-moco-go" : "bg-destructive"
			)}
		>
			<Icon className="size-3.5 stroke-[3.5]" />
		</span>
	);
}

function Rules({ allowed, rules }: { allowed: boolean; rules: string[] }) {
	return (
		<ul className={cn(PANEL, "gap-3 p-4")}>
			{rules.map((rule) => (
				<li
					className="flex items-start gap-2.5 font-medium text-foreground text-sm/snug"
					key={rule}
				>
					<RuleSign allowed={allowed} />
					{rule}
				</li>
			))}
		</ul>
	);
}

/** How to use the logo: the space around it, its smallest size, and what not to do to it. */
export function UsageNotes() {
	return (
		<div className="flex flex-col gap-5">
			<div className="grid gap-5 md:grid-cols-2">
				<ClearSpace />
				<MinimumSize />
			</div>
			<ul className="grid grid-cols-2 gap-5 lg:grid-cols-4">
				{DONTS.map((dont) => (
					<li className={PANEL} key={dont.id}>
						<div className={cn(STAGE, "h-32 overflow-hidden")}>
							{dont.picture}
						</div>
						<p className="flex items-start gap-2 p-3 font-bold text-foreground text-sm/snug">
							<RuleSign allowed={false} />
							{dont.label}
						</p>
					</li>
				))}
			</ul>
			<div className="grid gap-5 md:grid-cols-2">
				<Rules allowed rules={DOS} />
				<Rules allowed={false} rules={NEVER} />
			</div>
		</div>
	);
}
