import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

/*
 * The share card, in the site's game look: our own mark and name, what the
 * site holds, and the fan site notice. Night ground with blue, aqua and
 * yellow shards, the chaos lightning colours of mo.co's key art. No Supercell or mo.co art. The label,
 * headline and notice are set in mocoSans like the site's titles; the wordmark
 * stays in Golos Text. Drawn once at build time.
 */

export const alt = "Megacharged, the unofficial mo.co field guide";
export const size = { height: 630, width: 1200 };
export const contentType = "image/png";

/**
 * The Megacharged mark, the same drawing as Mark in @mocodb/ui/components/wordmark:
 * three claw slashes, black on a white tile here, since the card is dark.
 * Black and white only. Our own drawing.
 */
const MARK_GLYPH =
	"M34.92 9.57C25.4 11.04 17.72 20.88 10.91 40.31C24.55 26.21 32.23 16.38 34.92 9.57ZM46.34 13.8C35.6 16.83 25.75 29.44 15.56 53.2C32.58 34.77 42.43 22.16 46.34 13.8ZM53.2 23.86C43.68 25.33 36 35.16 29.19 54.59C42.83 40.5 50.51 30.66 53.2 23.86Z";

// The card is drawn once at build time, so the build does not need to trace
// these files into the server output.
const file = (path: string) =>
	readFile(
		/* turbopackIgnore: true */ join(
			/* turbopackIgnore: true */ process.cwd(),
			path
		)
	);

/** The game font files live in the ui package, used as given. */
const MOCO_SANS = "../../packages/ui/src/fonts/moco-sans";

export default async function OpenGraphImage() {
	const [golos, mocoBlackItalic, mocoBold] = await Promise.all([
		file("assets/og/golos-text-900.woff"),
		file(`${MOCO_SANS}/mocoSans-BlackItalic.otf`),
		file(`${MOCO_SANS}/mocoSans-Bold.otf`),
	]);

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
					THE UNOFFICIAL FIELD GUIDE
				</div>
				<div
					style={{
						display: "flex",
						flexDirection: "column",
						fontFamily: "mocoSans",
						fontSize: 88,
						fontStyle: "italic",
						fontWeight: 900,
						lineHeight: 0.94,
					}}
				>
					<span>EVERY BOSS,</span>
					<span>MONSTER</span>
					<span>
						AND <span style={{ color: "#ffe100", marginLeft: 20 }}>MAP</span>
					</span>
				</div>
			</div>

			<div
				style={{
					color: "#b9c0cc",
					display: "flex",
					fontFamily: "mocoSans",
					fontSize: 22,
					fontWeight: 700,
				}}
			>
				Maps, bosses, monsters and gear for mo.co. A fan site, not endorsed by
				Supercell.
			</div>
		</div>,
		{
			...size,
			fonts: [
				{ data: golos, name: "Golos Text", style: "normal", weight: 900 },
				{
					data: mocoBlackItalic,
					name: "mocoSans",
					style: "italic",
					weight: 900,
				},
				{ data: mocoBold, name: "mocoSans", style: "normal", weight: 700 },
			],
		}
	);
}
