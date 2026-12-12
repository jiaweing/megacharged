"use client";

import {
	DownloadButton,
	type DownloadButtonMessages,
	type DownloadButtonSize,
} from "@mocodb/ui/components/download-button";

import { browserHost, downloadFile } from "@/lib/download-file";

/**
 * The site's one download button: it fetches `href` with real progress and
 * saves it as `name` (see lib/download-file.ts). Every place a visitor
 * downloads a file uses it.
 */
export function FileDownloadButton({
	className,
	href,
	label,
	labels,
	name,
	size,
}: {
	className?: string;
	href: string;
	/** What the button does, for screen readers: "Download the mark as SVG". */
	label: string;
	/** Visible text, when it is not "Download". */
	labels?: Partial<DownloadButtonMessages>;
	/** The name the file is saved under. */
	name: string;
	size?: DownloadButtonSize;
}) {
	return (
		<DownloadButton
			aria-label={label}
			className={className}
			labels={labels}
			onDownload={(report) => downloadFile(href, name, report, browserHost)}
			size={size}
		/>
	);
}
