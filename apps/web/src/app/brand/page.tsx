import { BRAND_PATH } from "@mocodb/game-data/site";
import { buttonVariants } from "@mocodb/ui/components/button";
import { Tag } from "@mocodb/ui/components/tag";
import { cn } from "@mocodb/ui/lib/utils";
import { DownloadIcon } from "lucide-react";
import type { Metadata } from "next";

import { ColourSwatch } from "@/components/brand/colour-swatch";
import { LogoTile } from "@/components/brand/logo-tile";
import { UsageNotes } from "@/components/brand/usage-notes";
import { PageBand, SectionHead } from "@/components/game/bits";
import {
	BRAND_FONTS,
	BRAND_ZIP,
	type BrandColour,
	LOGO_COLOURS,
	LOGO_VARIANTS,
	type LogoShape,
	PNG_SIZES,
	SITE_COLOURS,
} from "@/lib/brand-kit";

export const metadata: Metadata = {
	alternates: { canonical: BRAND_PATH },
	description:
		"The Megacharged logo in black and white as SVG and PNG, the site's colours and fonts, and how to use them. Megacharged is an unofficial mo.co fan site.",
	title: "Brand kit",
};

const SECTION = "flex flex-col gap-6";
const LEAD = "max-w-2xl font-medium text-base/relaxed text-muted-foreground";
const SUBHEAD = "text-2xl";

const SHAPES: {
	grid: string;
	lead: string;
	shape: LogoShape;
	title: string;
}[] = [
	{
		grid: "sm:grid-cols-2 lg:grid-cols-4",
		lead: "The three claws on their tile. Use it alone where space is tight: icons, avatars, corners.",
		shape: "mark",
		title: "The mark",
	},
	{
		grid: "md:grid-cols-2",
		lead: "The mark with the Megacharged wordmark. Use this one wherever it fits.",
		shape: "logo",
		title: "The logo",
	},
];

function Colours({
	colours,
	title,
}: {
	colours: readonly BrandColour[];
	title: string;
}) {
	return (
		<div className="flex flex-col gap-3">
			<h3 className={SUBHEAD}>{title}</h3>
			<ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
				{colours.map((colour) => (
					<ColourSwatch colour={colour} key={colour.hex} />
				))}
			</ul>
		</div>
	);
}

/**
 * /brand: the brand kit. Every logo file with its downloads, the colours
 * with their hex values, the fonts of the site and how to use the logo.
 * Everything on it is our own; the page shows no game data.
 */
export default function BrandPage() {
	return (
		<>
			<PageBand>
				<div className="flex max-w-3xl flex-col items-start gap-5">
					<Tag tone="mint">Brand kit</Tag>
					<h1 className="moco-display text-[clamp(2.4rem,8vw,4.75rem)] text-white">
						Logo, colours and <span className="text-moco-cyan">fonts</span>
					</h1>
					<p className="max-w-2xl font-medium text-lg/relaxed text-white/85">
						The Megacharged claw mark and wordmark in black and white, ready to
						download, with the colours and fonts of the site. Megacharged is an
						unofficial fan site and is not affiliated with Supercell, the makers
						of mo.co.
					</p>
					<a
						className={buttonVariants({ size: "lg", variant: "cta" })}
						download={BRAND_ZIP.name}
						href={BRAND_ZIP.href}
					>
						<DownloadIcon aria-hidden="true" data-icon="inline-start" />
						Download all (zip)
					</a>
				</div>
			</PageBand>

			<div className="mx-auto flex w-full max-w-6xl flex-col gap-16 px-5 pt-4 pb-20 md:gap-20 md:px-8 md:pb-28">
				<section className={SECTION}>
					<SectionHead accent="wordmark" tag="Logo" title="Mark and">
						<p className={LEAD}>
							Each one comes as an SVG and as a PNG with a transparent
							background, {PNG_SIZES.join(", ")} px wide. The zip holds all of
							them.
						</p>
					</SectionHead>
					{SHAPES.map(({ grid, lead, shape, title }) => (
						<div className="flex flex-col gap-3" key={shape}>
							<h3 className={SUBHEAD}>{title}</h3>
							<p className={LEAD}>{lead}</p>
							<div className={cn("grid gap-5", grid)}>
								{LOGO_VARIANTS.filter((variant) => variant.shape === shape).map(
									(variant) => (
										<LogoTile key={variant.id} variant={variant} />
									)
								)}
							</div>
						</div>
					))}
				</section>

				<section className={SECTION}>
					<SectionHead
						accent="colours"
						tag="Colours"
						title="Black, white and the site's"
						tone="amber"
					>
						<p className={LEAD}>
							The logo is black or white, nothing else. The colours of the site
							go around it, never into it.
						</p>
					</SectionHead>
					<Colours colours={LOGO_COLOURS} title="The logo" />
					<Colours colours={SITE_COLOURS} title="The site" />
				</section>

				<section className={SECTION}>
					<SectionHead accent="fonts" tag="Type" title="The two" tone="blue">
						<p className={LEAD}>
							The site is set in two fonts. In the logo files the wordmark is
							drawn as shapes, so they need no font.
						</p>
					</SectionHead>
					<ul className="grid gap-5 md:grid-cols-2">
						{BRAND_FONTS.map((font) => (
							<li
								className="flex flex-col gap-3 rounded-2xl bg-card p-5 text-card-foreground shadow-[0_3px_0_var(--surface-lip)]"
								key={font.name}
							>
								<p
									className={cn(
										"text-[clamp(2rem,7vw,3.25rem)] text-heading leading-none",
										font.fontClass
									)}
								>
									{font.sample}
								</p>
								<h3 className={SUBHEAD}>{font.name}</h3>
								<p className="font-medium text-foreground text-sm/snug">
									{font.use}
								</p>
								<p className="font-medium text-muted-foreground text-sm/snug">
									{font.licence}
								</p>
								<a
									className="mt-auto w-fit font-bold text-heading-accent text-sm underline underline-offset-4 hover:text-foreground"
									href={font.href}
									rel="noopener noreferrer"
									target="_blank"
								>
									{font.credit}
								</a>
							</li>
						))}
					</ul>
				</section>

				<section className={SECTION}>
					<SectionHead accent="it" tag="Usage" title="How to use" tone="orange">
						<p className={LEAD}>
							A few rules keep the logo looking the same wherever it shows up.
						</p>
					</SectionHead>
					<UsageNotes />
				</section>

				<section className="flex flex-col gap-3 rounded-2xl bg-muted p-5 md:p-6">
					<h2 className="text-2xl md:text-3xl">An unofficial fan site</h2>
					<p className="max-w-3xl font-medium text-base/relaxed text-foreground">
						Megacharged is made by fans of mo.co. It is not affiliated with,
						endorsed by or sponsored by Supercell, the game&apos;s makers. The
						claw mark is our own drawing and the wordmark is set in Golos Text:
						nothing in this kit is Supercell or mo.co art, and the kit gives no
						rights to any of theirs.
					</p>
				</section>
			</div>
		</>
	);
}
