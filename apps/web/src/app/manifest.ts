import type { MetadataRoute } from "next";

/** Changes with the icon drawing, so an installed app or a returning visitor gets the new files. */
const ICONS = "claw-1";

export default function manifest(): MetadataRoute.Manifest {
	return {
		background_color: "#2d0443",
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
		name: "mocodb",
		short_name: "mocodb",
		start_url: "/",
		theme_color: "#1d052a",
	};
}
