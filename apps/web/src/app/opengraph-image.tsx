import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

/*
 * The share card. Our own mark and name say whose site it is; Supercell's
 * unmodified mo.co logo (see GameLogo) says which game it is about, under the
 * word "unofficial". Drawn once at build time.
 */

export const alt = "mocodb, the unofficial field guide to mo.co";
export const size = { height: 630, width: 1200 };
export const contentType = "image/png";

const file = (path: string) => readFile(join(process.cwd(), path));

// The drawn part of the logo file: 672 by 366 of 1000 by 500, from 152, 60.
const LOGO_WIDTH = 450;
const SCALE = LOGO_WIDTH / 672;

export default async function OpenGraphImage() {
	const [bungee, golos, figtree, logo] = await Promise.all([
		file("assets/og/bungee-400.woff"),
		file("assets/og/golos-text-900.woff"),
		file("assets/og/figtree-600.woff"),
		file("public/game/moco-logo-white-stroke.png"),
	]);

	return new ImageResponse(
		<div
			style={{
				background: "#2d0443",
				color: "#ffffff",
				display: "flex",
				flexDirection: "column",
				height: "100%",
				justifyContent: "space-between",
				padding: "64px 72px",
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
					fill="#883cb9"
				/>
				<path
					d="M905 60 1010 120 975 30 1090 130 1065 40 1180 190 1060 150 1085 230 985 150 1005 220Z"
					fill="#383898"
				/>
				<path
					d="M1010 470 1075 440 1058 485 1130 458 1050 560 1066 505Z"
					fill="#00bcfe"
				/>
			</svg>

			<div style={{ alignItems: "center", display: "flex", gap: 18 }}>
				{/* biome-ignore lint/a11y/noSvgWithoutTitle: next/og prints a title as text on the card */}
				<svg height="64" viewBox="0 0 32 32" width="64">
					<rect fill="#883cb9" height="32" rx="9" width="32" />
					<path d="M16 4.5 27.5 16 16 27.5 4.5 16Z" fill="#00bcfe" />
					<path d="M16 10 22 16 16 22 10 16Z" fill="#2d0443" />
					<circle cx="16" cy="16" fill="#ffffff" r="2.4" />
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
					<span>moco</span>
					<span style={{ color: "#00bcfe" }}>db</span>
				</div>
			</div>

			<div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
				<div
					style={{
						color: "#00bcfe",
						display: "flex",
						fontFamily: "Bungee",
						fontSize: 38,
						lineHeight: 1,
					}}
				>
					THE UNOFFICIAL FIELD GUIDE TO
				</div>
				<div
					style={{
						display: "flex",
						height: 366 * SCALE,
						overflow: "hidden",
						width: LOGO_WIDTH,
					}}
				>
					{/* biome-ignore lint/performance/noImgElement: next/og draws plain img elements */}
					<img
						alt="mo.co"
						height={500 * SCALE}
						src={`data:image/png;base64,${logo.toString("base64")}`}
						style={{ marginLeft: -152 * SCALE, marginTop: -60 * SCALE }}
						width={1000 * SCALE}
					/>
				</div>
			</div>

			<div
				style={{
					color: "rgba(255, 255, 255, 0.82)",
					display: "flex",
					fontFamily: "Figtree",
					fontSize: 26,
					fontWeight: 600,
				}}
			>
				Maps, bosses, monsters and gear. A fan site, not endorsed by Supercell.
			</div>
		</div>,
		{
			...size,
			fonts: [
				{ data: bungee, name: "Bungee", style: "normal", weight: 400 },
				{ data: golos, name: "Golos Text", style: "normal", weight: 900 },
				{ data: figtree, name: "Figtree", style: "normal", weight: 600 },
			],
		}
	);
}
