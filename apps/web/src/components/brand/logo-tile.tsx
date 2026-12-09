import { buttonVariants } from "@mocodb/ui/components/button";
import { cn } from "@mocodb/ui/lib/utils";
import { DownloadIcon } from "lucide-react";
import type { CSSProperties } from "react";

import { filesOf, type LogoVariant, svgFile } from "@/lib/brand-kit";

/**
 * The ground a logo is shown on. It is the same in light and dark mode: a
 * black logo needs its light ground whatever the page around it looks like.
 */
export const GROUND: Record<LogoVariant["ground"], string> = {
	dark: "bg-moco-night",
	light: "bg-[#f4f4f2]",
};

/** One logo file as a picture, at the size its box gives it. */
export function LogoPicture({
	className,
	style,
	variant,
}: {
	className?: string;
	style?: CSSProperties;
	variant: LogoVariant;
}) {
	return (
		// biome-ignore lint/performance/noImgElement: the logo file itself is shown, as it is served
		<img
			alt={`Megacharged ${variant.name.toLowerCase()}`}
			className={className}
			decoding="async"
			height={variant.height}
			src={svgFile(variant).href}
			style={style}
			width={variant.width}
		/>
	);
}

/** One logo on its ground, with a download button for each of its files. */
export function LogoTile({ variant }: { variant: LogoVariant }) {
	return (
		<article className="flex flex-col overflow-hidden rounded-2xl bg-card text-card-foreground shadow-[0_3px_0_var(--surface-lip)]">
			<div
				className={cn(
					"flex h-44 items-center justify-center px-6",
					GROUND[variant.ground]
				)}
			>
				<LogoPicture
					className={
						variant.shape === "mark" ? "size-24" : "h-auto w-full max-w-[19rem]"
					}
					variant={variant}
				/>
			</div>
			<div className="flex flex-1 flex-col gap-2 p-4">
				<h3 className="text-xl">{variant.name}</h3>
				<p className="font-medium text-muted-foreground text-sm/snug">
					{variant.note}
				</p>
				<ul className="mt-auto flex flex-wrap gap-2 pt-2">
					{filesOf(variant).map((file, index) => (
						<li key={file.name}>
							<a
								aria-label={`Download ${variant.name.toLowerCase()} as ${file.label}`}
								className={buttonVariants({
									size: "sm",
									variant: index === 0 ? "default" : "secondary",
								})}
								download={file.name}
								href={file.href}
							>
								<DownloadIcon aria-hidden="true" data-icon="inline-start" />
								{file.label}
							</a>
						</li>
					))}
				</ul>
			</div>
		</article>
	);
}
