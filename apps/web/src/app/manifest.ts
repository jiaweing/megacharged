import type { MetadataRoute } from "next";

import { BAR_COLOR } from "@/lib/bar-color";

/** Changes with the icon drawing, so an installed app or a returning visitor gets the new files. */
const ICONS = "claw-smooth-4";

export default function manifest(): MetadataRoute.Manifest {
	return {
		// The splash ground behind the icon: the icon's own black.
		background_color: "#000000",
		description:
			"A fan-made map and database for mo.co. Unofficial and not endorsed by Supercell.",
		display: "standalone",
		icons: [
			{
				sizes: "192x192",
				src: `/favicon/web-app-manifest-192x192.png?v=${ICONS}`,
				type: "image/png",
			},
			{
				sizes: "512x512",
				src: `/favicon/web-app-manifest-512x512.png?v=${ICONS}`,
				type: "image/png",
			},
		],
		name: "Megacharged",
		short_name: "Megacharged",
		start_url: "/",
		// The browser bar of the installed app sits on the top bar: same colour.
		theme_color: BAR_COLOR,
	};
}
