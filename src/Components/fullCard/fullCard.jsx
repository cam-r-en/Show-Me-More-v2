import { useEffect } from "react";
import { useItemDetails } from "./useItemDetails.js";
import {
  getFallbackItemImage,
  getItemImage,
  getItemDetails,
} from "./utility.js";
import {
  AlbumTracklist,
  ModalDetailsList,
  FeaturedContent,
  ModalActions,
} from "./ModalContentParts.jsx";
import "./Modal.css";

// The modal stays focused on layout; the hook prepares item data and child
// components render each section so those responsibilities stay separate.
export default function FullCard({
  item,
  customImages,
  externalUrl: providedExternalUrl,
  onClose,
  onNavigate,
}) {
  useEffect(() => {
    if (!item) return undefined;

    const scrollY = window.scrollY;
    const body = document.body;
    const previousStyles = {
      position: body.style.position,
      top: body.style.top,
      width: body.style.width,
      overflow: body.style.overflow,
    };

    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.width = "100%";
    body.style.overflow = "hidden";

    return () => {
      body.style.position = previousStyles.position;
      body.style.top = previousStyles.top;
      body.style.width = previousStyles.width;
      body.style.overflow = previousStyles.overflow;
      window.scrollTo(0, scrollY);
    };
  }, [item]);

  // Fetches extra provider-specific details and merges them with the original item.
  const itemDetails = useItemDetails(item);

  if (!item) return null;
  const { displayItem, isLoading } = itemDetails;

  const imageSrc = getItemImage(displayItem, customImages);
  const details = getItemDetails(displayItem);
  // Prefer an explicitly supplied destination, then URLs included by the item provider.
  const externalUrl =
    providedExternalUrl ||
    displayItem.externalUrl ||
    displayItem.url ||
    displayItem.external_urls?.spotify;
  const isAlbum = displayItem.type === "album";
  const isArtist = displayItem.type === "artist";

  return (
    <div className="modal-overlay" onClick={onClose}>
      {/* e.stopPropagation prevents clicks inside the modal card from closing it */}
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <button
          className="modal-close"
          onClick={onClose}
          aria-label="Close details"
        >
          <span className="modal-close-desktop">✕</span>
          <span className="modal-close-mobile">{"<"}</span>
        </button>

        <img
          src={imageSrc}
          alt={displayItem.name || displayItem.title}
          className={`modal-image${isAlbum ? " modal-image-album" : ""}${isArtist ? " modal-image-artist" : ""}`}
          onError={(event) => {
            event.currentTarget.onerror = null;
            event.currentTarget.src = getFallbackItemImage(displayItem);
          }}
        />
        
        <h3 className="modal-title">{displayItem.name || displayItem.title}</h3>
        {isLoading && (
          <div className="modal-loading-content" role="status" aria-live="polite">
            <span className="modal-loading-spinner" aria-hidden="true" />
            <span>Loading additional content...</span>
          </div>
        )}

        {/* Keep metadata, artist recommendations, and navigation actions in separate sections. */}
        <ModalDetailsList details={details} />
        {displayItem.bioSourceUrl && (
          <a
            className="modal-source-link"
            href={displayItem.bioSourceUrl}
            target="_blank"
            rel="noreferrer"
          >
            Description source: Wikipedia
          </a>
        )}
        
        <FeaturedContent displayItem={displayItem} />
        {(displayItem.type === "album" || displayItem.type === "music") && (
          <AlbumTracklist tracks={displayItem.tracklist} />
        )}

        <ModalActions externalUrl={externalUrl} onNavigate={onNavigate} />
      </div>
    </div>
  );
}