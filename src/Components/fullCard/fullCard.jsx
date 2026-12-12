import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ErrorMaintenanceNote } from "../ApiError.jsx";
import { useItemDetails } from "./useItemDetails.js";
import PhotoCredit from "../books/PhotoCredit.jsx";
import {
  getFallbackItemImage,
  getItemImage,
  getItemDetails,
  normalizeMusicName,
} from "./utility.js";
import {
  AlbumTracklist,
  ModalDetailsList,
  FeaturedContent,
  ModalActions,
} from "./ModalContentParts.jsx";
import "./Modal.css";

// Match cards by provider ID or normalized identity when navigating the stack.
function getCardIdentityKeys(item) {
  const type = String(item.type || item.mediaType || "").toLowerCase();
  const identity =
    type === "song"
      ? (item.trackId ?? item.id)
      : type === "album"
        ? (item.collectionId ?? item.id)
        : (item.id ?? item.slug);
  const keys = new Set();
  if (identity !== undefined && identity !== null) {
    keys.add(`${type}:id:${String(identity).toLowerCase()}`);
  }

  const name = normalizeMusicName(item.name || item.title || "");
  if (name) {
    const artist = normalizeMusicName(
      item.artist || item.artistName || item.creator || item.subtitle || "",
    );
    const album =
      type === "song"
        ? normalizeMusicName(
            item.collectionName || item.album?.name || item.album || "",
          )
        : "";
    keys.add(`${type}:name:${name}:${artist}:${album}`);
  }
  return keys;
}

function isSameCard(left, right) {
  const leftKeys = getCardIdentityKeys(left);
  return [...getCardIdentityKeys(right)].some((key) => leftKeys.has(key));
}

function formatPreviewTime(time) {
  const seconds = Number.isFinite(time) ? Math.max(0, Math.floor(time)) : 0;
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

// Song previews stop when their card is no longer active.
function SongPreviewPlayer({ src, name, isActive }) {
  const audioRef = useRef(null);
  const playbackRequestedRef = useRef(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackError, setPlaybackError] = useState(false);
  const progress = duration ? Math.min((currentTime / duration) * 100, 100) : 0;

  useEffect(() => {
    if (isActive) return;
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    audio.currentTime = 0;
    playbackRequestedRef.current = false;
    setCurrentTime(0);
  }, [isActive]);

  const togglePlayback = async () => {
    const audio = audioRef.current;
    if (!audio) return;

    setPlaybackError(false);
    if (audio.paused) {
      playbackRequestedRef.current = true;
      try {
        await audio.play();
      } catch (error) {
        console.error("Failed to play song preview:", error);
        setPlaybackError(true);
      }
    } else {
      audio.pause();
    }
  };

  const seek = (event) => {
    const audio = audioRef.current;
    if (!audio) return;
    const nextTime = Number(event.currentTarget.value);
    audio.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  return (
    <div className="modal-audio-preview">
      <span className="modal-audio-label">Song preview</span>
      <div className="modal-audio-controls">
        <button
          type="button"
          className="modal-audio-play"
          onClick={togglePlayback}
          aria-label={`${isPlaying ? "Pause" : "Play"} ${name} preview`}
          aria-pressed={isPlaying}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {isPlaying ? (
              <>
                <rect x="6" y="4" width="4" height="16" rx="1" />
                <rect x="14" y="4" width="4" height="16" rx="1" />
              </>
            ) : (
              <path d="M8 5v14l11-7z" />
            )}
          </svg>
        </button>
        <div className="modal-audio-timeline">
          <input
            type="range"
            className="modal-audio-seek"
            min="0"
            max={Math.max(duration, 1)}
            step="0.1"
            value={Math.min(currentTime, duration || 0)}
            onChange={seek}
            disabled={!duration}
            aria-label={`Seek ${name} preview`}
            aria-valuetext={
              duration
                ? `${formatPreviewTime(currentTime)} of ${formatPreviewTime(duration)}`
                : "Preview duration not loaded"
            }
            style={{ "--preview-progress": `${progress}%` }}
          />
          <div className="modal-audio-times" aria-hidden="true">
            <span>{formatPreviewTime(currentTime)}</span>
            <span>{duration ? formatPreviewTime(duration) : "--:--"}</span>
          </div>
        </div>
      </div>
      {playbackError && (
        <p className="modal-audio-error" role="alert">
          This preview couldn&apos;t be played.
          <ErrorMaintenanceNote />
        </p>
      )}
      <audio
        ref={audioRef}
        className="modal-audio-source"
        src={src}
        preload="metadata"
        aria-hidden="true"
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => setIsPlaying(false)}
        onTimeUpdate={(event) =>
          setCurrentTime(event.currentTarget.currentTime)
        }
        onLoadedMetadata={(event) => {
          setDuration(
            Number.isFinite(event.currentTarget.duration)
              ? event.currentTarget.duration
              : 0,
          );
        }}
        onError={() => {
          setIsPlaying(false);
          if (playbackRequestedRef.current) setPlaybackError(true);
        }}
      />
    </div>
  );
}

function FullCardPanel({
  item,
  customImages,
  externalUrl: providedExternalUrl,
  onClose,
  onNavigate,
  onOpenItem,
  isActive,
  depth,
  activeCardRef,
}) {
  const [detailsRetry, setDetailsRetry] = useState(0);
  const { displayItem, isLoading } = useItemDetails(item, detailsRetry);
  const imageSrc = getItemImage(
    displayItem,
    displayItem.type === "artist" && displayItem.artistNameAmbiguous
      ? {}
      : customImages,
  );
  const details = getItemDetails(displayItem);
  const externalUrl =
    providedExternalUrl ||
    displayItem.externalUrl ||
    displayItem.collectionViewUrl ||
    displayItem.url ||
    displayItem.external_urls?.spotify;
  const isMusicCover = ["album", "song"].includes(displayItem.type);
  const isArtist =
    displayItem.type === "artist" ||
    displayItem.type === "book-author" ||
    (displayItem.type === "book" && displayItem.shelf === "authors");
  const isBookCover = displayItem.type === "book" && !isArtist;

  return (
    <div
      ref={isActive ? activeCardRef : null}
      className={`modal-content modal-stack-card modal-stack-card--depth-${depth}${isActive ? " modal-stack-card--active" : ""}`}
      onClick={(event) => event.stopPropagation()}
      onAnimationEnd={(event) => {
        if (
          event.animationName === "modalCardReopen" ||
          event.animationName === "mobileModalCardReopen"
        ) {
          event.currentTarget.classList.remove("modal-stack-card--reopening");
        }
      }}
      aria-hidden={!isActive}
      inert={!isActive}
    >
      {isActive && (
        <button
          className="modal-close"
          onClick={onClose}
          aria-label="Close current card"
        >
          <span className="modal-close-desktop">✕</span>
          <span className="modal-close-mobile">✕</span>
        </button>
      )}

      <img
        src={imageSrc}
        alt={displayItem.name || displayItem.title}
        className={`modal-image${isMusicCover ? " modal-image-music-cover" : ""}${isArtist ? " modal-image-artist" : ""}${isBookCover ? " modal-image-book-cover" : ""}${displayItem.type === "game" ? " modal-image-game-cover" : ""}`}
        onError={(event) => {
          event.currentTarget.onerror = null;
          event.currentTarget.src = getFallbackItemImage(displayItem);
        }}
      />

      <PhotoCredit credit={displayItem.imageCredit} />
      <h3 className="modal-title">
        {displayItem.name || displayItem.title}
        {displayItem.type === "song" && displayItem.isExplicit && (
          <span className="explicit-badge" aria-label="Explicit lyrics">
            E
          </span>
        )}
      </h3>
      {displayItem.type === "artist" &&
        displayItem.artistNameAmbiguous &&
        (!displayItem.artistIdentityVerified || !displayItem.bio) && (
          <p className="modal-identity-note">
            Some artist details aren’t available from verified sources.
          </p>
        )}
      {displayItem.type === "song" && displayItem.previewUrl && (
        <SongPreviewPlayer
          src={displayItem.previewUrl}
          name={displayItem.name || displayItem.title}
          isActive={isActive}
        />
      )}
      {isLoading && (
        <div
          className="modal-loading-content"
          role="status"
          aria-label="Loading additional content"
        >
          <span className="modal-loading-dot" aria-hidden="true" />
          <span className="modal-loading-dot" aria-hidden="true" />
          <span className="modal-loading-dot" aria-hidden="true" />
        </div>
      )}

      <ModalDetailsList
        details={details}
        displayItem={displayItem}
        onOpenItem={onOpenItem}
      />
      {displayItem.type === "artist" && displayItem.artistCatalogStatus && (
        <div className="modal-author-error" role="status">
          <p>
            {displayItem.artistCatalogStatus === "ambiguous"
              ? "Tracks and albums are unavailable because multiple artists share this name. Search for the artist and choose a specific suggestion."
              : displayItem.artistCatalogStatus === "unverified"
                ? "Tracks and albums are unavailable until this artist is identified. Search for the artist and choose a specific suggestion."
                : displayItem.artistCatalogStatus === "not-found"
                  ? "No matching artist was found in the music catalog."
                  : displayItem.artistCatalogStatus === "empty"
                    ? "No tracks or albums are available for this artist."
                    : "Some artist tracks or albums couldn’t be loaded."}
          </p>
          {displayItem.artistCatalogStatus === "error" && (
            <>
              <ErrorMaintenanceNote />
              <button
                type="button"
                onClick={() => setDetailsRetry((count) => count + 1)}
              >
                Try again
              </button>
            </>
          )}
        </div>
      )}
      {displayItem.bookDetailErrors.length > 0 && (
        <div className="modal-author-error" role="alert">
          <p>
            Some details couldn&apos;t be loaded:{" "}
            {displayItem.bookDetailErrors.join("; ")}
          </p>
          <button
            type="button"
            onClick={() => setDetailsRetry((count) => count + 1)}
          >
            Try again
          </button>
        </div>
      )}
      {displayItem.type === "book-author" &&
        !isLoading &&
        displayItem.bookDetailErrors.length === 0 &&
        displayItem.bookAuthorMatches.length === 0 &&
        displayItem.bookAuthorWorks.length === 0 && (
          <p className="modal-identity-note">No works found for this author.</p>
        )}
      {displayItem.type === "book" &&
        ["series", "genres"].includes(displayItem.shelf) &&
        !isLoading &&
        displayItem.bookDetailErrors.length === 0 &&
        (displayItem.shelf === "series"
          ? displayItem.bookSeriesPreview
          : displayItem.bookGenrePreview
        ).length === 0 && (
          <p className="modal-identity-note">No matching titles found.</p>
        )}
      {displayItem.bookEdition?.url && (
        <a
          className="modal-source-link"
          href={displayItem.bookEdition.url}
          target="_blank"
          rel="noreferrer"
        >
          View this catalog edition
        </a>
      )}
      {displayItem.bioSourceUrl && (
        <a
          className="modal-source-link"
          href={displayItem.bioSourceUrl}
          target="_blank"
          rel="noreferrer"
        >
          Description source: {displayItem.bioSourceLabel || "Wikipedia"}
        </a>
      )}
      {displayItem.creditsSourceUrl && (
        <a
          className="modal-source-link"
          href={displayItem.creditsSourceUrl}
          target="_blank"
          rel="noreferrer"
        >
          Credits source: MusicBrainz
        </a>
      )}

      <FeaturedContent displayItem={displayItem} onOpenItem={onOpenItem} />
      {displayItem.type === "book" &&
        displayItem.bookSeries.books.length > 0 && (
          <p className="modal-identity-note">
            Related entries may be incomplete.
          </p>
        )}
      {displayItem.type === "book" &&
        displayItem.bookSeriesPreview.length > 0 && (
          <p className="modal-identity-note">
            Title matches may include related works and do not represent a
            complete series.
          </p>
        )}
      {(displayItem.type === "album" || displayItem.type === "music") && (
        <AlbumTracklist
          tracks={displayItem.tracklist}
          artist={displayItem.artist || displayItem.artistName || ""}
          imageUrl={displayItem.imageUrl}
          onOpenItem={onOpenItem}
        />
      )}

      <ModalActions
        externalUrl={externalUrl}
        onNavigate={() => onNavigate(displayItem)}
        displayItem={displayItem}
      />
    </div>
  );
}

// Linked cards share a stack; reopening an existing item brings it to the front.
function FullCardStack({
  item,
  customImages,
  externalUrl: providedExternalUrl,
  onClose,
  onNavigate,
}) {
  const [cards, setCards] = useState(() => [
    { item, externalUrl: providedExternalUrl },
  ]);
  const [reopenVersion, setReopenVersion] = useState(0);
  const activeCardRef = useRef(null);

  useLayoutEffect(() => {
    const scrollX = window.scrollX;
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
      window.scrollTo({ left: scrollX, top: scrollY, behavior: "instant" });
    };
  }, []);

  useEffect(() => {
    if (!reopenVersion || !activeCardRef.current) return;
    const activeCard = activeCardRef.current;
    activeCard.scrollTop = 0;
    activeCard.classList.remove("modal-stack-card--reopening");
    void activeCard.offsetWidth;
    activeCard.classList.add("modal-stack-card--reopening");
  }, [reopenVersion]);

  const openItem = (nextItem) => {
    if (activeCardRef.current) activeCardRef.current.scrollTop = 0;
    const existingIndex = cards.findIndex((card) =>
      isSameCard(card.item, nextItem),
    );
    if (existingIndex < 0) {
      setCards((currentCards) => [...currentCards, { item: nextItem }]);
      return;
    }

    setCards((currentCards) => {
      const currentIndex = currentCards.findIndex((card) =>
        isSameCard(card.item, nextItem),
      );
      if (currentIndex < 0) return [...currentCards, { item: nextItem }];
      const nextCards = [...currentCards];
      const [existingCard] = nextCards.splice(currentIndex, 1);
      nextCards.push(existingCard);
      return nextCards;
    });
    setReopenVersion((currentVersion) => currentVersion + 1);
  };
  const closeActiveCard = () => {
    if (cards.length === 1) {
      onClose();
      return;
    }
    setCards((currentCards) => currentCards.slice(0, -1));
  };
  const stackLayoutClass =
    cards.length === 2
      ? " modal-stack-cards--pair"
      : cards.length >= 3
        ? " modal-stack-cards--stacked"
        : "";

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-stack-shell">
        <div className={`modal-stack-cards${stackLayoutClass}`}>
          {cards.map((card, index) => {
            const depth = Math.min(cards.length - index - 1, 3);
            const isActive = index === cards.length - 1;
            const itemIdentity =
              [...getCardIdentityKeys(card.item)].join("|") || `item-${index}`;

            return (
              <FullCardPanel
                key={itemIdentity}
                item={card.item}
                customImages={customImages}
                externalUrl={card.externalUrl}
                onClose={closeActiveCard}
                onNavigate={onNavigate}
                onOpenItem={openItem}
                isActive={isActive}
                depth={depth}
                activeCardRef={activeCardRef}
              />
            );
          })}
        </div>

        {cards.length > 1 && (
          <nav className="modal-stack-controls" aria-label="Card navigation">
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                setCards((currentCards) => currentCards.slice(0, -1));
              }}
            >
              ← Previous card
            </button>
            {cards.length >= 3 && (
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  onClose();
                }}
              >
                Close all cards
              </button>
            )}
          </nav>
        )}
      </div>
    </div>
  );
}

export default function FullCard(props) {
  const { item } = props;
  if (!item) return null;

  const itemIdentity =
    item.id ?? item.slug ?? item.name ?? item.title ?? "item";
  return (
    <FullCardStack
      key={`${item.type || item.mediaType || ""}:${itemIdentity}`}
      {...props}
    />
  );
}
