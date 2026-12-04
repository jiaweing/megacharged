"use client";

import { cn } from "@mocodb/ui/lib/utils";
import { useEffect, useState } from "react";

import { ENV } from "../env";

type Status = "checking" | "online" | "offline";

const copy: Record<Status, { label: string; line: string }> = {
	checking: { label: "Checking", line: "Calling the mocodb API." },
	offline: {
		label: "Offline",
		line: "The mocodb API is not answering right now.",
	},
	online: { label: "Online", line: "The mocodb API is answering." },
};

/** Live check of the mocodb API, shown as a status light with a label. */
export default function ApiStatus() {
	const [status, setStatus] = useState<Status>("checking");

	useEffect(() => {
		const controller = new AbortController();
		const timer = setTimeout(() => controller.abort(), 6000);
		fetch(ENV.NEXT_PUBLIC_SERVER_URL, { signal: controller.signal })
			.then((response) => setStatus(response.ok ? "online" : "offline"))
			.catch(() => setStatus("offline"))
			.finally(() => clearTimeout(timer));
		return () => {
			clearTimeout(timer);
			controller.abort();
		};
	}, []);

	return (
		<div aria-live="polite" className="flex items-center gap-4" role="status">
			<span
				aria-hidden="true"
				className={cn(
					"size-5 shrink-0 rotate-45 rounded-[5px]",
					status === "online" && "bg-moco-mint",
					status === "offline" && "bg-moco-orange",
					status === "checking" && "animate-pulse bg-white/60"
				)}
			/>
			<div>
				<p className="font-black font-heading text-2xl text-white uppercase leading-none tracking-tight">
					{copy[status].label}
				</p>
				<p className="mt-1 font-medium text-sm text-white/75">
					{copy[status].line}
				</p>
			</div>
		</div>
	);
}
