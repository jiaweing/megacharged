"use client";

import { cn } from "@mocodb/ui/lib/utils";
// biome-ignore lint/performance/noNamespaceImport: ramka publishes its parts to be read as one namespace and tree-shakes it
import * as Lightbox from "@ramka/react/lightbox";
import {
	ChevronLeftIcon,
	ChevronRightIcon,
	XIcon,
	ZoomInIcon,
	ZoomOutIcon,
} from "lucide-react";
import { type ReactNode, useState } from "react";

/** One picture the viewer can show full screen. */
export interface ViewerImage {
	alt: string;
	/** Shown under the picture; leave it out unless there is real text. */
	caption?: string;
	height: number;
	id: string;
	src: string;
	/** A smaller file for the thumbnail row; the full picture otherwise. */
	thumb?: string;
	width: number;
}

/** Thumbnails show from this many pictures up, on desktop only. */
const THUMBS_FROM = 4;

/**
 * The one full screen image viewer of the site: pinch, wheel and button zoom,
 * swipe between pictures, pull down to close, Esc and the arrow keys. Put a
 * ViewerTrigger for each picture on the page inside it; the picture grows
 * out of its trigger and shrinks back into it when closed.
 */
export function ImageViewer({
	children,
	images,
}: {
	children: ReactNode;
	images: readonly ViewerImage[];
}) {
	const many = images.length > 1;
	const thumbs = images.length >= THUMBS_FROM;
	return (
		<Lightbox.Root viewTransition="snappy">
			{children}
			<Lightbox.Portal className="moco-viewer">
				<Lightbox.Backdrop className="moco-viewer-backdrop" />
				<Lightbox.Content
					aria-label="Image viewer"
					className="moco-viewer-content"
					data-many={many ? "" : undefined}
					data-thumbs={thumbs ? "" : undefined}
				>
					<Lightbox.Slides
						aria-label="Images"
						aria-roledescription="carousel"
						className="moco-viewer-slides"
					>
						{images.map((image, index) => (
							<Lightbox.Slide className="moco-viewer-slide" key={image.id}>
								<Lightbox.Item
									aria-label={
										many ? `${index + 1} of ${images.length}` : image.alt
									}
									aria-roledescription="slide"
									caption={image.caption}
									index={index}
									itemId={image.id}
								>
									<Lightbox.Zoom>
										<ViewerMedia image={image} />
									</Lightbox.Zoom>
								</Lightbox.Item>
							</Lightbox.Slide>
						))}
					</Lightbox.Slides>

					<div className="moco-viewer-bar moco-viewer-chrome">
						<Lightbox.ZoomOut
							aria-label="Zoom out"
							className="moco-viewer-button"
						>
							<ZoomOutIcon aria-hidden />
						</Lightbox.ZoomOut>
						<Lightbox.ZoomIn
							aria-label="Zoom in"
							className="moco-viewer-button"
						>
							<ZoomInIcon aria-hidden />
						</Lightbox.ZoomIn>
						<Lightbox.Close aria-label="Close" className="moco-viewer-button">
							<XIcon aria-hidden />
						</Lightbox.Close>
					</div>

					{many ? (
						<>
							<Lightbox.Previous
								aria-label="Previous"
								className="moco-viewer-button moco-viewer-step moco-viewer-chrome"
							>
								<ChevronLeftIcon aria-hidden />
							</Lightbox.Previous>
							<Lightbox.Next
								aria-label="Next"
								className="moco-viewer-button moco-viewer-step moco-viewer-chrome"
							>
								<ChevronRightIcon aria-hidden />
							</Lightbox.Next>
						</>
					) : null}

					<div className="moco-viewer-foot moco-viewer-chrome">
						<Lightbox.Caption className="moco-viewer-caption" />
						{many ? (
							<Lightbox.Counter className="moco-viewer-counter">
								{({ current, total }) => `${current} of ${total}`}
							</Lightbox.Counter>
						) : null}
						{thumbs ? (
							<Lightbox.ThumbnailGroup
								aria-label="Thumbnails"
								className="moco-viewer-thumbs"
							>
								{images.map((image, index) => (
									<Lightbox.Thumbnail
										aria-label={image.alt}
										className="moco-viewer-thumb"
										index={index}
										key={image.id}
									>
										{/* biome-ignore lint/performance/noImgElement: game art comes from the game API at its final size */}
										<img
											alt=""
											decoding="async"
											height={image.height}
											loading="lazy"
											src={image.thumb ?? image.src}
											width={image.width}
										/>
									</Lightbox.Thumbnail>
								))}
							</Lightbox.ThumbnailGroup>
						) : null}
					</div>
				</Lightbox.Content>
			</Lightbox.Portal>
		</Lightbox.Root>
	);
}

interface Size {
	height: number;
	width: number;
}

const NO_SIZE: Partial<Size> = {};

/** The stored size when it is a real one, else nothing. */
const storedSize = ({ height, width }: ViewerImage): Size | undefined =>
	width > 0 && height > 0 ? { height, width } : undefined;

/**
 * The full picture in its slide. The viewer lays the picture out from its
 * size, so a missing or zero stored size is read from the loaded file
 * instead of guessing a shape. A cached file fires no load event, so the ref
 * also reads a picture that is already complete.
 */
function ViewerMedia({ image }: { image: ViewerImage }) {
	const [natural, setNatural] = useState<Size | undefined>(undefined);
	const { height, width }: Partial<Size> =
		storedSize(image) ?? natural ?? NO_SIZE;
	const measure = (node: HTMLImageElement | null) => {
		if (!node || storedSize(image)) {
			return;
		}
		const read = () => {
			if (node.naturalWidth > 0) {
				setNatural({ height: node.naturalHeight, width: node.naturalWidth });
			}
		};
		if (node.complete) {
			read();
			return;
		}
		node.addEventListener("load", read, { once: true });
		return () => node.removeEventListener("load", read);
	};
	return (
		<Lightbox.Media className="moco-viewer-media" height={height} width={width}>
			{/* biome-ignore lint/performance/noImgElement: game art comes from the game API at its final size */}
			<img
				alt={image.alt}
				decoding="async"
				draggable={false}
				height={height}
				ref={measure}
				src={image.src}
				width={width}
			/>
		</Lightbox.Media>
	);
}

/**
 * A picture on the page that opens the viewer at one image. Hand the image
 * ref to the picture's img so the viewer grows out of it.
 */
export function ViewerTrigger({
	children,
	className,
	imageId,
	label,
}: {
	children: (imageRef: (node: HTMLImageElement | null) => void) => ReactNode;
	className?: string;
	imageId: string;
	label: string;
}) {
	return (
		<Lightbox.Trigger
			aria-label={label}
			className={cn("moco-viewer-trigger", className)}
			itemId={imageId}
		>
			{({ imageRef }) => children(imageRef)}
		</Lightbox.Trigger>
	);
}
