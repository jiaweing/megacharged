import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

/*
 * The share card: our own mark and name, what the site holds, and the fan
 * site notice. No Supercell or mo.co art. Drawn once at build time.
 */

export const alt = "mocodb, the unofficial mo.co field guide";
export const size = { height: 630, width: 1200 };
export const contentType = "image/png";

const file = (path: string) => readFile(join(process.cwd(), path));

export default async function OpenGraphImage() {
	const [bungee, golos, figtree] = await Promise.all([
		file("assets/og/bungee-400.woff"),
		file("assets/og/golos-text-900.woff"),
		file("assets/og/figtree-600.woff"),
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

			<div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
				<div
					style={{
						color: "#00bcfe",
						display: "flex",
						fontFamily: "Bungee",
						fontSize: 34,
						lineHeight: 1,
					}}
				>
					THE UNOFFICIAL FIELD GUIDE
				</div>
				<div
					style={{
						display: "flex",
						flexDirection: "column",
						fontFamily: "Golos Text",
						fontSize: 84,
						fontWeight: 900,
						letterSpacing: -2.5,
						lineHeight: 1,
						maxWidth: 760,
					}}
				>
					<span>Every boss, monster</span>
					<span>
						and <span style={{ color: "#ffe100", marginLeft: 20 }}>map</span>
					</span>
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
				Maps, bosses, monsters and gear for mo.co. A fan site, not endorsed by
				Supercell.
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
