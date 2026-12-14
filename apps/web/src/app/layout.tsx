import { SITE_ORIGIN } from "@mocodb/game-data/site";
import { FanNotice } from "@mocodb/ui/components/fan-notice";
import type { Metadata, Viewport } from "next";
import Script from "next/script";

import "../index.css";
import ChunkReload from "@/components/chunk-reload";
import ErrorReporter from "@/components/error-reporter";
import { ChaosOutlineDefs } from "@/components/game/chaos-outline";
import Header from "@/components/header";
import Providers from "@/components/providers";
import PwaRegistration from "@/components/pwa-registration";
import { FootLinks } from "@/components/screen/foot-links";
import { SiteFoot } from "@/components/screen/site-foot";
import VersionWatch from "@/components/version-watch";
import { apiBase } from "@/lib/asset";
import { BAR_COLOR } from "@/lib/bar-color";
import { buildId } from "@/lib/build-id";

export const metadata: Metadata = {
	description:
		"A fan-made map and database for mo.co. Unofficial and not endorsed by Supercell.",
	// Share cards need a full address for their picture.
	metadataBase: new URL(SITE_ORIGIN),
	openGraph: {
		locale: "en_US",
		siteName: "Megacharged",
		type: "website",
	},
	title: {
		default: "Megacharged, the unofficial mo.co field guide",
		template: "%s | Megacharged",
	},
	twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
	themeColor: BAR_COLOR,
	// The page reaches under the phone's notch and home bar, so
	// env(safe-area-inset-*) has values: the body keeps clear of the notch
	// (globals.css) and the floating sheets of the home bar (sheet.tsx).
	viewportFit: "cover",
};

export default function RootLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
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
				<ChaosOutlineDefs />
				<PwaRegistration />
				<VersionWatch />
				<ErrorReporter build={buildId()} />

				<Providers>
					<div className="flex min-h-svh flex-col">
						<Header />
						<main className="flex min-h-0 flex-1 flex-col">{children}</main>
						<SiteFoot>
							<FanNotice>
								<FootLinks />
							</FanNotice>
						</SiteFoot>
					</div>
				</Providers>
			</body>
		</html>
	);
}
