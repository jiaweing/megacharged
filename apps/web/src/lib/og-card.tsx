import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

/*
 * The share card, in the site's game look: our own mark and name, a label,
 * a headline and one line of facts. Night ground with blue, aqua and yellow
 * shards, the chaos lightning colours of mo.co's key art. No Supercell or
 * mo.co art. The label, headline and facts are set in mocoSans like the
 * site's titles; the wordmark stays in Golos Text.
 */

export const OG_SIZE = { height: 630, width: 1200 };
export const OG_TYPE = "image/png";

/**
 * The Megacharged mark, the same drawing as Mark in @mocodb/ui/components/wordmark:
 * three claw slashes, black on a white tile here, since the card is dark.
 * Black and white only. Our own drawing.
 */
const MARK_GLYPH =
	"M34.92 9.57C25.4 11.04 17.72 20.88 10.91 40.31C24.55 26.21 32.23 16.38 34.92 9.57ZM46.34 13.8C35.6 16.83 25.75 29.44 15.56 53.2C32.58 34.77 42.43 22.16 46.34 13.8ZM53.2 23.86C43.68 25.33 36 35.16 29.19 54.59C42.83 40.5 50.51 30.66 53.2 23.86Z";

// The server runs from apps/web with the whole repo beside it (next start),
// so the font files are read from the source tree, not traced into the output.
const file = (path: string) =>
	readFile(
		/* turbopackIgnore: true */ join(
			/* turbopackIgnore: true */ process.cwd(),
			path
		)
	);

/** The game font files live in the ui package, used as given. */
const MOCO_SANS = "../../packages/ui/src/fonts/moco-sans";

let fonts: ReturnType<typeof loadFonts> | undefined;

const loadFonts = async () => {
	const [golos, mocoBlackItalic, mocoBold] = await Promise.all([
		file("assets/og/golos-text-900.woff"),
		file(`${MOCO_SANS}/mocoSans-BlackItalic.otf`),
		file(`${MOCO_SANS}/mocoSans-Bold.otf`),
	]);
	return [
		{
			data: golos,
			name: "Golos Text",
			style: "normal" as const,
			weight: 900 as const,
		},
		{
			data: mocoBlackItalic,
			name: "mocoSans",
			style: "italic" as const,
			weight: 900 as const,
		},
		{
			data: mocoBold,
			name: "mocoSans",
			style: "normal" as const,
			weight: 700 as const,
		},
	];
};

/** The headline's size: as large as the longest line allows in three lines. */
export const headlineSize = (lines: readonly string[]): number => {
	const longest = Math.max(...lines.map((line) => line.length), 1);
	const total = lines.join(" ").length;
	if (longest <= 12 && lines.length <= 3) {
		return 88;
	}
	if (total <= 22) {
		return 80;
	}
	if (total <= 36) {
		return 68;
	}
	return 56;
};

const TRAILING_MARK = /[,.;:]$/;

/** The facts line ends on a whole word within the limit, with an ellipsis when cut. */
export const clipNote = (text: string, limit = 130): string => {
	if (text.length <= limit) {
		return text;
	}
	const cut = text.slice(0, limit);
	const lastSpace = cut.lastIndexOf(" ");
	return `${cut.slice(0, lastSpace > 0 ? lastSpace : limit).replace(TRAILING_MARK, "")}…`;
};

export interface ShareCardProps {
	/** Last headline line, in yellow (a variant such as "TIER 2", or "MAP"). */
	accent?: string;
	/** The skewed orange label above the headline. */
	chip: string;
	/** Headline lines, upper case. */
	lines: string[];
	/** Small grey line at the bottom. */
	note: string;
}

export async function shareCard({ accent, chip, lines, note }: ShareCardProps) {
	fonts ??= loadFonts().catch((error: unknown) => {
		// Try the files again on the next card.
		fonts = undefined;
		throw error;
	});
	const size = headlineSize(accent ? [...lines, accent] : lines);
	return new ImageResponse(
		<div
			style={{
				background: "#0d0e10",
				color: "#ffffff",
				display: "flex",
				flexDirection: "column",
				height: "100%",
				justifyContent: "space-between",
				padding: "56px 72px",
				position: "relative",
				width: "100%",
			}}
		>
			{/* biome-ignore lint/a11y/noSvgWithoutTitle: next/og prints a title as text on the card */}
			<svg
				height="630"
				style={{ left: 0, position: "absolute", top: 0 }}
				viewBox="0 0 1200 630"
				width="1200"
			>
				<path
					d="M700 -20 1240 -20 1240 360 980 500 1030 360 820 430 960 190 760 250Z"
					fill="#238ceb"
				/>
				<path
					d="M905 60 1010 120 975 30 1090 130 1065 40 1180 190 1060 150 1085 230 985 150 1005 220Z"
					fill="#04f7d3"
				/>
				<path
					d="M1010 470 1075 440 1058 485 1130 458 1050 560 1066 505Z"
					fill="#ffe100"
				/>
			</svg>

			<div style={{ alignItems: "center", display: "flex", gap: 18 }}>
				{/* biome-ignore lint/a11y/noSvgWithoutTitle: next/og prints a title as text on the card */}
				<svg height="64" viewBox="0 0 64 64" width="64">
					<rect fill="#ffffff" height="64" rx="18" width="64" />
					<path d={MARK_GLYPH} fill="#000000" fillRule="evenodd" />
				</svg>
				<div
					style={{
						display: "flex",
						fontFamily: "Golos Text",
						fontSize: 56,
						fontWeight: 900,
						letterSpacing: -1.5,
					}}
				>
					<span>Mega</span>
					<span style={{ opacity: 0.6 }}>charged</span>
				</div>
			</div>

			<div
				style={{
					alignItems: "flex-start",
					display: "flex",
					flexDirection: "column",
					gap: 22,
				}}
			>
				<div
					style={{
						background: "#ff5331",
						color: "#ffffff",
						display: "flex",
						fontFamily: "mocoSans",
						fontSize: 30,
						fontStyle: "italic",
						fontWeight: 900,
						lineHeight: 1,
						padding: "12px 22px 10px",
						transform: "skewX(-8deg)",
					}}
				>
					{chip}
				</div>
				<div
					style={{
						display: "flex",
						flexDirection: "column",
						fontFamily: "mocoSans",
						fontSize: size,
						fontStyle: "italic",
						fontWeight: 900,
						lineHeight: 0.94,
						maxWidth: 920,
					}}
				>
					{lines.map((line) => (
						<span key={line}>{line}</span>
					))}
					{accent ? <span style={{ color: "#ffe100" }}>{accent}</span> : null}
				</div>
			</div>

			<div
				style={{
					color: "#b9c0cc",
					display: "flex",
					fontFamily: "mocoSans",
					fontSize: 22,
					fontWeight: 700,
					maxWidth: 900,
				}}
			>
				{note}
			</div>
		</div>,
		{ ...OG_SIZE, fonts: await fonts }
	);
}
