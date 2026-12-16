"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

import {
	buildReport,
	createReportGate,
	rememberBuild,
	sendReport,
} from "@/lib/error-report";
import { trail } from "@/lib/trail";

/** One gate per page load: the same error is sent once, five errors at most. */
const gate = createReportGate();

/** What a browser says about an error in another site's script: nothing to go on. */
const OPAQUE_SCRIPT_ERROR = "Script error.";

const send = (source: "window" | "promise", error: unknown) => {
	const report = buildReport(source, error);
	const firstFrame = report.stack?.split("\n", 2)[1] ?? "";
	if (gate(`${report.message}\n${firstFrame}`)) {
		sendReport(report);
	}
};

/**
 * Sends a report for an error no error page caught: a script that threw or a
 * promise nobody handled. Also hands the page's build to the error pages and
 * notes each page opened for the reports to come (lib/trail.ts).
 * Renders nothing.
 */
export default function ErrorReporter({ build }: { build: string }) {
	// In render, so an error page drawn in the same pass already has it.
	rememberBuild(build);

	const pathname = usePathname();
	useEffect(() => {
		trail.pageOpened(pathname);
	}, [pathname]);

	useEffect(() => {
		const onError = (event: ErrorEvent) => {
			if (!event.error && event.message === OPAQUE_SCRIPT_ERROR) {
				return;
			}
			send("window", event.error ?? event.message);
		};
		const onRejection = (event: PromiseRejectionEvent) => {
			send("promise", event.reason);
		};
		window.addEventListener("error", onError);
		window.addEventListener("unhandledrejection", onRejection);
		return () => {
			window.removeEventListener("error", onError);
			window.removeEventListener("unhandledrejection", onRejection);
		};
	}, []);

	return null;
}
