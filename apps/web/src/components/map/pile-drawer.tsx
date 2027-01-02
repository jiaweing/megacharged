import {
	Drawer,
	DrawerBody,
	DrawerContent,
	DrawerHeader,
	DrawerTitle,
} from "@mocodb/ui/components/drawer";
import { type ReactNode, useState } from "react";

/** Phone: the pile's markers in the bottom drawer, big rows a thumb can hit. */
export function PhoneList({
	children,
	label,
	onClose,
	onSelect,
}: {
	children: (pick: (markerId: string) => void) => ReactNode;
	label: string;
	onClose: () => void;
	onSelect?: (id: string | undefined) => void;
}) {
	// Closes with its slide first, then leaves the map.
	const [open, setOpen] = useState(true);
	return (
		<Drawer
			onOpenChange={setOpen}
			onOpenChangeComplete={(next) => {
				if (!next) {
					onClose();
				}
			}}
			open={open}
		>
			<DrawerContent aria-label={label}>
				<DrawerHeader>
					<DrawerTitle>{label}</DrawerTitle>
				</DrawerHeader>
				<DrawerBody className="px-2">
					<ul className="moco-pile-items">
						{children((markerId) => {
							onSelect?.(markerId);
							setOpen(false);
						})}
					</ul>
				</DrawerBody>
			</DrawerContent>
		</Drawer>
	);
}
