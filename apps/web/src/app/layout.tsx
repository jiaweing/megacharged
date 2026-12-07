import { hasPatchHistory, SITE_ORIGIN } from "@mocodb/game-data/site";
import { FanNotice } from "@mocodb/ui/components/fan-notice";
import type { Metadata, Viewport } from "next";
import Script from "next/script";

import "../index.css";
import ChunkReload from "@/components/chunk-reload";
import Header from "@/components/header";
import Providers from "@/components/providers";
import PwaRegistration from "@/components/pwa-registration";
import { SiteFoot } from "@/components/screen/site-foot";
import { apiBase } from "@/lib/asset";
import { getVersions } from "@/lib/game-api";

export const metadata: Metadata = {
	description:
		"A fan-made map and database for mo.co. Unofficial and not endorsed by Supercell.",
	// Share cards need a full address for their picture.
	metadataBase: new URL(SITE_ORIGIN),
	title: {
		default: "mocodb, the unofficial mo.co field guide",
		template: "%s | mocodb",
	},
	twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
	themeColor: "#0d0e10",
};

export default async function RootLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	const versions = await getVersions();

	return (
		// data-api hands the API address to the browser; see apiBase.
		<html data-api={apiBase()} lang="en" suppressHydrationWarning>
			<head>
				<ChunkReload />
				{process.env.NODE_ENV === "production" && (
					<Script
						data-domain={new URL(SITE_ORIGIN).host}
						defer
						src="https://data.amajor.ai/js/script.outbound-links.js"
						strategy="afterInteractive"
					/>
				)}
			</head>
			<body className="antialiased">
				<PwaRegistration />

				<Providers>
					<div className="flex min-h-svh flex-col">
						<Header patches={hasPatchHistory(versions?.versions)} />
						<main className="flex min-h-0 flex-1 flex-col">{children}</main>
						<SiteFoot>
							<FanNotice />
						</SiteFoot>
					</div>
				</Providers>
			</body>
		</html>
	);
}
