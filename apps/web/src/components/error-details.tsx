"use client";

import { buttonVariants } from "@mocodb/ui/components/button";
import { CheckIcon, CopyIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import type { ClientErrorReport, ReportSource } from "@/lib/client-error";
import { buildReport, detailsText, sendReport } from "@/lib/error-report";

/** How long the button says what happened before it offers to copy again. */
const SHOWN_MS = 1600;

type Copied = "idle" | "done" | "failed";

const LABEL: Record<Copied, string> = {
	done: "Copied",
	failed: "Not copied",
	idle: "Copy details",
};

/**
 * The foot of an error page: sends the error's report once, then shows its
 * id and a button that copies the id, error code, build, page and device, to
 * paste wherever the reader tells us about it.
 */
export function ErrorDetails({
	error,
	source,
}: {
	error: unknown;
	source: ReportSource;
}) {
	const [report, setReport] = useState<ClientErrorReport | null>(null);
	const [copied, setCopied] = useState<Copied>("idle");
	const reported = useRef<unknown>(null);

	useEffect(() => {
		// Once per error, also when development mode runs effects twice.
		if (reported.current === error) {
			return;
		}
		reported.current = error;
		const next = buildReport(source, error);
		setReport(next);
		sendReport(next);
	}, [error, source]);

	useEffect(() => {
		if (copied === "idle") {
			return;
		}
		const timer = window.setTimeout(() => setCopied("idle"), SHOWN_MS);
		return () => window.clearTimeout(timer);
	}, [copied]);

	if (!report) {
		return null;
	}

	const copy = async () => {
		try {
			await navigator.clipboard.writeText(detailsText(report));
			setCopied("done");
		} catch {
			setCopied("failed");
		}
	};

	return (
		<div className="flex flex-wrap items-center gap-x-4 gap-y-2">
			<p className="font-medium text-sm text-white/60">
				Error id <span className="font-mono text-white/85">{report.id}</span>
				{report.digest ? (
					<>
						{" "}
						· code{" "}
						<span className="font-mono text-white/85">{report.digest}</span>
					</>
				) : null}
			</p>
			<button
				className={buttonVariants({ size: "xs", variant: "secondary" })}
				onClick={copy}
				type="button"
			>
				{copied === "done" ? (
					<CheckIcon aria-hidden="true" data-icon="inline-start" />
				) : (
					<CopyIcon aria-hidden="true" data-icon="inline-start" />
				)}
				<span aria-live="polite">{LABEL[copied]}</span>
			</button>
		</div>
	);
}
