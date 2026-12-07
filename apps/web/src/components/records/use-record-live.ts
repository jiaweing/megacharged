"use client";

import { type RecordCardProps, recordId, recordPicture } from "./record-art";
import { type LiveModel, useLiveModel } from "./use-live-model";
import { useLiveTrigger } from "./use-live-trigger";

/**
 * One record card's behaviour, the same for rows and grid cards: the
 * trigger and live model, and the props of its button (select on click,
 * selected state, design hooks).
 */
export function useRecordLive({
	onSelect,
	record,
	selected = false,
}: Pick<RecordCardProps, "onSelect" | "record" | "selected">) {
	const { bind, viewRef, wanted } = useLiveTrigger();
	const live: LiveModel = useLiveModel(recordPicture(record).modelUrl, wanted);
	const button = {
		...bind,
		"aria-current": selected ? ("true" as const) : undefined,
		"data-kind": record.kind,
		"data-record": recordId(record),
		"data-selected": selected ? "" : undefined,
		onClick: () => onSelect?.(record),
		ref: viewRef,
		type: "button" as const,
	};
	return { button, live };
}
