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
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
	DropdownMenuTrigger,
} from "@mocodb/ui/components/dropdown-menu";
import { usePhone } from "@mocodb/ui/hooks/use-phone";
import { cn } from "@mocodb/ui/lib/utils";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import {
	type ComponentProps,
	createContext,
	type ReactElement,
	type ReactNode,
	use,
	useEffect,
	useId,
	useState,
} from "react";

/**
 * DropDrawer (after github.com/jiaweing/DropDrawer): one API for a menu.
 * On a desktop and an iPad it is the dropdown menu it always was; on a
 * phone it is the bottom drawer (drawer.tsx) with big rows a thumb can hit.
 * A submenu opens as its own page in the same drawer, with a back button
 * and its name on top, never as a second card off the side of the screen.
 */

const ROOT_PAGE = "root";

interface Page {
	id: string;
	title: ReactNode;
}

interface DrawerMenu {
	close: () => void;
	page: string;
	pages: Page[];
	pop: () => void;
	push: (page: Page) => void;
}

/** Is this a phone (a drawer) and, there, which page is showing? */
const MenuContext = createContext<DrawerMenu | null>(null);

/** The page the rows below belong to. */
const PageContext = createContext(ROOT_PAGE);

/** The page a Sub opens, for its trigger and its content. */
const SubContext = createContext<string | null>(null);

/** On a phone, is this row on the page that is showing? */
function useShown(): boolean {
	const menu = use(MenuContext);
	return menu === null || menu.page === use(PageContext);
}

function DropDrawer({
	children,
	opens = false,
}: {
	children: ReactNode;
	/** Opens as soon as it is there: its button was pressed before its code was in. */
	opens?: boolean;
}) {
	const phone = usePhone();
	const [open, setOpen] = useState(false);
	const [pages, setPages] = useState<Page[]>([]);

	// After the first render, closed, so it opens with its usual motion.
	useEffect(() => {
		if (opens) {
			setOpen(true);
		}
	}, [opens]);

	if (!phone) {
		return (
			<DropdownMenu onOpenChange={(next) => setOpen(next)} open={open}>
				{children}
			</DropdownMenu>
		);
	}

	const menu: DrawerMenu = {
		close: () => setOpen(false),
		page: pages.at(-1)?.id ?? ROOT_PAGE,
		pages,
		pop: () => setPages((stack) => stack.slice(0, -1)),
		push: (page) => setPages((stack) => [...stack, page]),
	};

	return (
		<MenuContext value={menu}>
			<Drawer
				onOpenChange={(next) => setOpen(next)}
				onOpenChangeComplete={(next) => {
					if (!next) {
						setPages([]);
					}
				}}
				open={open}
			>
				{children}
			</Drawer>
		</MenuContext>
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

function DropDrawerTrigger(props: TriggerProps) {
	return use(MenuContext) ? (
		<DrawerTrigger data-slot="drop-drawer-trigger" {...props} />
	) : (
		<DropdownMenuTrigger data-slot="drop-drawer-trigger" {...props} />
	);
}

function DropDrawerContent({
	align,
	children,
	className,
	side,
	sideOffset,
	title,
}: {
	align?: "start" | "center" | "end";
	children: ReactNode;
	/** The dropdown's card on a desktop and an iPad. */
	className?: string;
	side?: "top" | "bottom" | "left" | "right";
	sideOffset?: number;
	/** The drawer's name on a phone, over the first page. */
	title: string;
}) {
	const menu = use(MenuContext);
	if (!menu) {
		return (
			<DropdownMenuContent
				align={align}
				className={className}
				side={side}
				sideOffset={sideOffset}
			>
				{children}
			</DropdownMenuContent>
		);
	}

	const sub = menu.pages.at(-1);
	return (
		<DrawerContent aria-label={title}>
			<DrawerHeader>
				{sub ? (
					<div className="flex min-w-0 items-center gap-1">
						<button
							aria-label="Back"
							className="-ml-2 flex size-9 shrink-0 items-center justify-center rounded-full text-foreground outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60"
							onClick={menu.pop}
							type="button"
						>
							<ChevronLeftIcon className="size-5 stroke-3" />
						</button>
						<DrawerTitle>{sub.title}</DrawerTitle>
					</div>
				) : (
					<DrawerTitle>{title}</DrawerTitle>
				)}
			</DrawerHeader>
			<DrawerBody className="px-2 pb-3">
				<div
					className="fade-in-0 slide-in-from-right-4 flex animate-in flex-col duration-200 motion-reduce:animate-none"
					key={menu.page}
					role="menu"
				>
					<PageContext value={ROOT_PAGE}>{children}</PageContext>
				</div>
			</DrawerBody>
		</DrawerContent>
	);
}

/** A big phone row; on a desktop, the dropdown's row. */
const ROW =
	"flex min-h-12 w-full select-none items-center gap-3 rounded-xl px-3 text-left font-semibold text-base outline-none hover:bg-accent focus-visible:bg-accent active:bg-accent disabled:pointer-events-none disabled:opacity-50 data-inset:pl-11 data-[variant=destructive]:text-destructive [&_svg:not([class*='size-'])]:size-5 [&_svg]:shrink-0";

function DropDrawerItem({
	children,
	className,
	disabled,
	icon,
	inset,
	onClick,
	variant = "default",
}: {
	children: ReactNode;
	className?: string;
	disabled?: boolean;
	/** An icon at the end of the row. */
	icon?: ReactNode;
	inset?: boolean;
	onClick?: () => void;
	variant?: "default" | "destructive";
}) {
	const menu = use(MenuContext);
	const shown = useShown();
	if (!menu) {
		return (
			<DropdownMenuItem
				className={className}
				disabled={disabled}
				inset={inset}
				onClick={onClick}
				variant={variant}
			>
				{children}
				{icon ? <span className="ml-auto flex">{icon}</span> : null}
			</DropdownMenuItem>
		);
	}
	if (!shown) {
		return null;
	}
	return (
		<button
			className={cn(ROW, className)}
			data-inset={inset}
			data-slot="drop-drawer-item"
			data-variant={variant}
			disabled={disabled}
			onClick={() => {
				onClick?.();
				menu.close();
			}}
			role="menuitem"
			type="button"
		>
			<span className="min-w-0 flex-1 truncate">{children}</span>
			{icon ? <span className="flex text-muted-foreground">{icon}</span> : null}
		</button>
	);
}

function DropDrawerLabel({
	children,
	className,
	inset,
}: {
	children: ReactNode;
	className?: string;
	inset?: boolean;
}) {
	const menu = use(MenuContext);
	const shown = useShown();
	if (!menu) {
		return (
			<DropdownMenuLabel className={className} inset={inset}>
				{children}
			</DropdownMenuLabel>
		);
	}
	if (!shown) {
		return null;
	}
	return (
		<div
			className={cn(
				"px-3 pt-2 pb-1 font-black font-heading text-muted-foreground text-xs uppercase tracking-wide data-inset:pl-11",
				className
			)}
			data-inset={inset}
			data-slot="drop-drawer-label"
		>
			{children}
		</div>
	);
}

function DropDrawerSeparator({ className }: { className?: string }) {
	const menu = use(MenuContext);
	const shown = useShown();
	if (!menu) {
		return <DropdownMenuSeparator className={className} />;
	}
	if (!shown) {
		return null;
	}
	return (
		<hr
			className={cn(
				"mx-3 my-1 h-0.5 shrink-0 rounded-full border-0 bg-muted",
				className
			)}
			data-slot="drop-drawer-separator"
		/>
	);
}

function DropDrawerGroup({
	children,
	className,
}: {
	children: ReactNode;
	className?: string;
}) {
	const menu = use(MenuContext);
	const shown = useShown();
	if (!menu) {
		return (
			<DropdownMenuGroup className={className}>{children}</DropdownMenuGroup>
		);
	}
	// A hidden group still holds the pages of its submenus.
	if (!shown) {
		return children;
	}
	return (
		<div
			className={cn("flex flex-col", className)}
			data-slot="drop-drawer-group"
		>
			{children}
		</div>
	);
}

function DropDrawerSub({ children }: { children: ReactNode }) {
	const menu = use(MenuContext);
	const id = useId();
	if (!menu) {
		return <DropdownMenuSub>{children}</DropdownMenuSub>;
	}
	return <SubContext value={id}>{children}</SubContext>;
}

function DropDrawerSubTrigger({
	children,
	className,
	icon,
	inset,
}: {
	children: ReactNode;
	className?: string;
	icon?: ReactNode;
	inset?: boolean;
}) {
	const menu = use(MenuContext);
	const sub = use(SubContext);
	const shown = useShown();
	if (!menu) {
		return (
			<DropdownMenuSubTrigger className={className} inset={inset}>
				{icon}
				{children}
			</DropdownMenuSubTrigger>
		);
	}
	if (!(shown && sub)) {
		return null;
	}
	return (
		<button
			aria-haspopup="menu"
			className={cn(ROW, className)}
			data-inset={inset}
			data-slot="drop-drawer-sub-trigger"
			onClick={() => menu.push({ id: sub, title: children })}
			role="menuitem"
			type="button"
		>
			{icon ? <span className="flex text-muted-foreground">{icon}</span> : null}
			<span className="min-w-0 flex-1 truncate">{children}</span>
			<ChevronRightIcon className="cn-rtl-flip size-5 text-muted-foreground" />
		</button>
	);
}

function DropDrawerSubContent({
	children,
	className,
}: {
	children: ReactNode;
	/** The submenu's card on a desktop and an iPad. */
	className?: string;
}) {
	const menu = use(MenuContext);
	const sub = use(SubContext);
	if (!menu) {
		return (
			<DropdownMenuSubContent className={className}>
				{children}
			</DropdownMenuSubContent>
		);
	}
	if (!sub) {
		return null;
	}
	// Rows of a deeper page may sit inside; each checks its own page.
	return <PageContext value={sub}>{children}</PageContext>;
}

export {
	DropDrawer,
	DropDrawerContent,
	DropDrawerGroup,
	DropDrawerItem,
	DropDrawerLabel,
	DropDrawerSeparator,
	DropDrawerSub,
	DropDrawerSubContent,
	DropDrawerSubTrigger,
	DropDrawerTrigger,
};
