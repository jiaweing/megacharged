"use client";

import {
	Drawer,
	DrawerBody,
	DrawerContent,
	DrawerHeader,
	DrawerTitle,
	DrawerTrigger,
} from "@mocodb/ui/components/drawer";
import {
	Popover,
	PopoverContent,
	PopoverTitle,
	PopoverTrigger,
} from "@mocodb/ui/components/popover";
import { usePhone } from "@mocodb/ui/hooks/use-phone";
import { cn } from "@mocodb/ui/lib/utils";
import {
	type ComponentProps,
	createContext,
	type ReactElement,
	type ReactNode,
	use,
} from "react";

/**
 * Credenza (after github.com/redpangilinan/credenza): one API for a card
 * that opens from a button. On a desktop and an iPad it is the popover it
 * always was, next to its button; on a phone it is the bottom drawer
 * (drawer.tsx), which a finger pulls taller, its body scrolling inside.
 * Megacharged has no modal dialogs, so the desktop side is the popover.
 */

const PhoneContext = createContext(false);

function Credenza({
	children,
	defaultOpen,
	onOpenChange,
	open,
}: {
	children: ReactNode;
	defaultOpen?: boolean;
	onOpenChange?: (open: boolean) => void;
	open?: boolean;
}) {
	const phone = usePhone();
	const change = onOpenChange
		? (next: boolean) => onOpenChange(next)
		: undefined;
	return (
		<PhoneContext value={phone}>
			{phone ? (
				<Drawer defaultOpen={defaultOpen} onOpenChange={change} open={open}>
					{children}
				</Drawer>
			) : (
				<Popover defaultOpen={defaultOpen} onOpenChange={change} open={open}>
					{children}
				</Popover>
			)}
		</PhoneContext>
	);
}

type TriggerProps = Omit<
	ComponentProps<"button">,
	"className" | "color" | "defaultValue" | "style"
> & {
	className?: string;
	/** Draw the trigger as this element instead of a plain button. */
	render?: ReactElement;
};

function CredenzaTrigger(props: TriggerProps) {
	return use(PhoneContext) ? (
		<DrawerTrigger data-slot="credenza-trigger" {...props} />
	) : (
		<PopoverTrigger data-slot="credenza-trigger" {...props} />
	);
}

function CredenzaContent({
	align,
	"aria-label": label,
	children,
	className,
	drawerLong,
	initialFocus,
	side,
	sideOffset,
}: {
	align?: "start" | "center" | "end";
	"aria-label"?: string;
	children: ReactNode;
	/** The popover's card on a desktop and an iPad. */
	className?: string;
	/** On a phone: known to hold more than half the screen (`long` in drawer.tsx). */
	drawerLong?: boolean;
	/** Where focus goes on open; touch never opens a keyboard on its own. */
	initialFocus?: (type: string) => boolean | HTMLElement | null | undefined;
	side?: "top" | "bottom" | "left" | "right";
	sideOffset?: number;
}) {
	if (use(PhoneContext)) {
		return (
			<DrawerContent
				aria-label={label}
				initialFocus={initialFocus}
				long={drawerLong}
			>
				{children}
			</DrawerContent>
		);
	}
	return (
		<PopoverContent
			align={align}
			aria-label={label}
			className={className}
			initialFocus={initialFocus}
			side={side}
			sideOffset={sideOffset}
		>
			{children}
		</PopoverContent>
	);
}

/**
 * A title row: on a phone the drawer's (title, round close button); on a
 * desktop a plain heading, `className` styling it.
 */
function CredenzaHeader({
	children,
	className,
	closeLabel,
}: {
	children: ReactNode;
	className?: string;
	closeLabel?: string;
}) {
	if (use(PhoneContext)) {
		return (
			<DrawerHeader closeLabel={closeLabel}>
				<DrawerTitle>{children}</DrawerTitle>
			</DrawerHeader>
		);
	}
	return <PopoverTitle className={className}>{children}</PopoverTitle>;
}

/** What scrolls: on a phone the drawer's body, on a desktop a plain box. */
function CredenzaBody({
	children,
	className,
	drawerClassName,
}: {
	children: ReactNode;
	className?: string;
	drawerClassName?: string;
}) {
	if (use(PhoneContext)) {
		return <DrawerBody className={drawerClassName}>{children}</DrawerBody>;
	}
	return <div className={cn(className)}>{children}</div>;
}

/** Is this inside a Credenza that is a drawer (a phone)? */
function useCredenzaPhone(): boolean {
	return use(PhoneContext);
}

export {
	Credenza,
	CredenzaBody,
	CredenzaContent,
	CredenzaHeader,
	CredenzaTrigger,
	useCredenzaPhone,
};
