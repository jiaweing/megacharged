import { FanNotice } from "@mocodb/ui/components/fan-notice";
import type { Metadata, Viewport } from "next";

import "../index.css";
import ChunkReload from "@/components/chunk-reload";
import Header from "@/components/header";
import Providers from "@/components/providers";
import PwaRegistration from "@/components/pwa-registration";

export const metadata: Metadata = {
	description:
		"A fan-made map and database for mo.co. Unofficial and not endorsed by Supercell.",
	title: {
		default: "mocodb, the unofficial mo.co field guide",
		template: "%s | mocodb",
	},
};

export const viewport: Viewport = {
	themeColor: "#06000f",
};

export default function RootLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	return (
		<html lang="en" suppressHydrationWarning>
			<head>
				<ChunkReload />
			</head>
			<body className="antialiased">
				<PwaRegistration />

				<Providers>
					<div className="flex min-h-svh flex-col">
						<Header />
						<main className="flex min-h-0 flex-1 flex-col">{children}</main>
						<FanNotice />
					</div>
				</Providers>
			</body>
		</html>
	);
}
