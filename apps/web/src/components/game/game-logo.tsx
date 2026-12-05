import { cn } from "@mocodb/ui/lib/utils";

/*
 * The picture is Supercell's own file with empty space around the logo. These
 * numbers show only the drawn part (672 by 366 of 1000 by 500, starting at
 * 152, 60) and leave every pixel of the logo itself as it is.
 */
const INK = { height: 366, left: 152, top: 60, width: 672 };
const FILE_WIDTH = 1000;
const percent = (part: number) => `${(part / INK.width) * 100}%`;

/**
 * Names the game this site is about with Supercell's own mo.co logo.
 *
 * The file is the unmodified one from Supercell's fan kit
 * (fankit.supercell.com, mo.co, Logo, "moco_logo_primary_white_stroke"). The
 * Fan Content Policy lets a fan site show it to identify the game. It is
 * never the site's own logo: do not redraw or recolour it, do not join it to
 * the mocodb name, and do not use it in the header, favicon or app icons.
 */
export function GameLogo({ className }: { className?: string }) {
	return (
		<p className={cn("flex w-fit flex-col items-start gap-2", className)}>
			<span className="font-black font-heading text-white text-xs uppercase tracking-wide md:text-sm">
				The unofficial field guide to
			</span>
			<span
				className="block w-36 overflow-hidden md:w-80"
				style={{ aspectRatio: `${INK.width} / ${INK.height}` }}
			>
				{/* biome-ignore lint/performance/noImgElement: a small fixed file, shown at its own proportions */}
				<img
					alt="mo.co"
					className="block max-w-none"
					decoding="async"
					height={500}
					src="/game/moco-logo-white-stroke.png"
					style={{
						marginLeft: `-${percent(INK.left)}`,
						marginTop: `-${percent(INK.top)}`,
						width: percent(FILE_WIDTH),
					}}
					width={FILE_WIDTH}
				/>
			</span>
		</p>
	);
}
