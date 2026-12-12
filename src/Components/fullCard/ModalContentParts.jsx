import { FALLBACK_GAME_IMAGE } from "../itemResults/games/gameResults.js";
import {
  formatTrackDuration,
  getFallbackItemImage,
  getHighResolutionArtworkUrl,
} from "./utility.js";
import MusicProviderLink from "./music/MusicProviderLink.jsx";
import BookProviderLink from "./books/BookProviderLink.jsx";

const defaultSongCover = `${import.meta.env.BASE_URL}imgs/Default%20%5BSongs%5D.png`;

// Render the preformatted label/value pairs prepared by the utility module.
export function ModalDetailsList({ details, displayItem, onOpenItem }) {
  return (
    <div className="modal-details">
      {details.map(({ label, value }) => {
        const albumName =
          displayItem?.collectionName ||
          displayItem?.album?.name ||
          (typeof displayItem?.album === "string" ? displayItem.album : "");
        const canOpenAlbum =
          label === "Album" &&
          displayItem?.type === "song" &&
          albumName &&
          onOpenItem;

        return (
          <p
            key={label}
            className={canOpenAlbum ? "modal-album-detail" : undefined}
          >
            <strong>{label}:</strong>{" "}
            {canOpenAlbum ? (
              <button
                type="button"
                className="modal-album-link"
                aria-label={`Open ${albumName} album details`}
                onClick={() =>
                  onOpenItem({
                    type: "album",
                    id:
                      displayItem.collectionId ||
                      `${displayItem.artist || displayItem.artistName || ""}:${albumName}`,
                    collectionId: displayItem.collectionId,
                    name: albumName,
                    artist:
                      displayItem.collectionArtistName ||
                      displayItem.artist ||
                      displayItem.artistName ||
                      "",
                    artistName:
                      displayItem.collectionArtistName ||
                      displayItem.artist ||
                      displayItem.artistName ||
                      "",
                    collectionArtistName: displayItem.collectionArtistName,
                    collectionName: albumName,
                    collectionType: displayItem.collectionType,
                    albumType: displayItem.albumType,
                    trackCount: displayItem.trackCount,
                    releaseDate: displayItem.releaseDate,
                    primaryGenreName: displayItem.primaryGenreName,
                    genres:
                      displayItem.genres ||
                      displayItem.tags ||
                      (displayItem.primaryGenreName
                        ? [displayItem.primaryGenreName]
                        : []),
                    tags:
                      displayItem.tags ||
                      displayItem.genres ||
                      (displayItem.primaryGenreName
                        ? [displayItem.primaryGenreName]
                        : []),
                    imageUrl: displayItem.imageUrl,
                    collectionViewUrl: displayItem.collectionViewUrl,
                    externalUrl:
                      displayItem.collectionViewUrl || displayItem.externalUrl,
                  })
                }
              >
                <img
                  src={
                    getHighResolutionArtworkUrl(displayItem.imageUrl) ||
                    defaultSongCover
                  }
                  alt=""
                  className="modal-album-cover"
                  onError={(event) => {
                    event.currentTarget.onerror = null;
                    event.currentTarget.src = defaultSongCover;
                  }}
                />
                {value}
              </button>
            ) : (
              value
            )}
          </p>
        );
      })}
    </div>
  );
}

// Build type-specific lists that open another full card when selected.
export function FeaturedContent({ displayItem, onOpenItem }) {
  const sections = [];

  if (displayItem.type === "artist") {
    if (displayItem.topTracks.length > 0) {
      sections.push({
        title: "Top Tracks",
        itemType: "song",
        items: displayItem.topTracks,
      });
    }
    if (displayItem.topAlbums.length > 0) {
      sections.push({
        title: "Top Albums",
        itemType: "album",
        items: displayItem.topAlbums,
      });
    }
  }

  if (displayItem.type === "book-author") {
    if (displayItem.bookAuthorMatches.length > 0) {
      sections.push({
        title: "Matching authors (select one)",
        itemType: "book-author",
        items: displayItem.bookAuthorMatches,
      });
    }
    if (displayItem.bookAuthorWorks.length > 0) {
      sections.push({
        title: "Works by this author",
        itemType: "book",
        items: displayItem.bookAuthorWorks,
      });
    }
  }

  if (displayItem.type === "book") {
    if (displayItem.bookGenrePreview.length > 0) {
      sections.push({
        title: `Explore ${displayItem.name}`,
        itemType: "book",
        items: displayItem.bookGenrePreview,
      });
    }
    if (displayItem.bookSeriesPreview.length > 0) {
      sections.push({
        title: "Matching series or character titles",
        itemType: "book",
        items: displayItem.bookSeriesPreview,
      });
    }
    if (displayItem.bookAuthors.length > 0) {
      sections.push({
        title: "Authors",
        itemType: "book-author",
        items: displayItem.bookAuthors,
      });
    }
    if (displayItem.bookSeries.books.length > 0) {
      sections.push({
        title: `More from ${displayItem.bookSeries.name || "this series"}`,
        itemType: "book",
        items: displayItem.bookSeries.books,
      });
    }
  }

  // The game-series endpoint is filtered before these entries reach the modal.
  if (displayItem.type === "game" && displayItem.seriesGames.length > 0) {
    sections.push({
      title: "Games in This Series",
      itemType: "game",
      items: displayItem.seriesGames,
    });
  }

  // Console cards show a short list of games exclusive to that console family.
  if (displayItem.type === "console" && displayItem.exclusiveGames.length > 0) {
    sections.push({
      title: "Popular Exclusives",
      itemType: "game",
      items: displayItem.exclusiveGames,
    });
  }

  if (!sections.length) return null;

  return (
    <div className="modal-featured-content">
      {sections.map(({ title, itemType, items }) => (
        <section key={title}>
          <h4>{title}</h4>
          <ul className="modal-cover-grid">
            {items.map((entry, index) => {
              const imageUrl = getHighResolutionArtworkUrl(
                entry.imageUrl ||
                  (entry.type === "game" || itemType === "game"
                    ? FALLBACK_GAME_IMAGE
                    : ["book", "book-author"].includes(itemType)
                      ? getFallbackItemImage({ type: itemType })
                      : ""),
              );
              const childItem = {
                ...entry,
                type: entry.type || itemType,
                id:
                  entry.id ??
                  entry.collectionId ??
                  entry.trackId ??
                  entry.slug ??
                  entry.externalUrl ??
                  `${itemType}:${entry.name}`,
                name: entry.name || entry.title,
                externalUrl: entry.externalUrl || entry.spotifyUrl || entry.url,
                ...(itemType === "song" || itemType === "album"
                  ? {
                      artist: entry.artistName || displayItem.name,
                      artistName: entry.artistName || displayItem.name,
                    }
                  : {}),
              };
              const titleClassName =
                itemType === "song" || itemType === "album"
                  ? "spotify-item-title"
                  : "featured-game-title";

              return (
                <li
                  key={
                    entry.id ||
                    entry.spotifyUrl ||
                    entry.externalUrl ||
                    `${entry.name}-${index}`
                  }
                >
                  <button
                    type="button"
                    className="modal-cover-button"
                    onClick={() => onOpenItem(childItem)}
                    aria-label={`Open ${childItem.name} details${itemType === "song" && childItem.isExplicit ? ", explicit lyrics" : ""}`}
                  >
                    {(imageUrl || entry.spotifyUrl || itemType === "song") && (
                      <img
                        src={imageUrl || defaultSongCover}
                        alt=""
                        className={
                          itemType === "book"
                            ? "modal-featured-book-cover"
                            : !imageUrl
                              ? "modal-cover-placeholder"
                              : ""
                        }
                        loading="lazy"
                        decoding="async"
                        onError={(event) => {
                          if (["book", "book-author"].includes(itemType)) {
                            event.currentTarget.onerror = null;
                            event.currentTarget.src = getFallbackItemImage({
                              type: itemType,
                            });
                          }
                        }}
                      />
                    )}
                    <span className={titleClassName}>
                      {childItem.name}
                      {itemType === "song" && childItem.isExplicit && (
                        <span className="explicit-badge explicit-badge--small">
                          E
                        </span>
                      )}
                    </span>{" "}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

// Show the album's complete provider-supplied track listing and credits.
export function AlbumTracklist({
  tracks = [],
  artist = "",
  imageUrl,
  onOpenItem,
}) {
  if (!tracks.length) return null;

  return (
    <section className="modal-tracklist">
      <h4>Tracklist</h4>
      <ol>
        {tracks.map((track, index) => (
          <li key={track.externalUrl || `${track.name}-${index}`}>
            <div className="modal-track-details">
              <button
                type="button"
                className="modal-track-title"
                onClick={() => {
                  const trackArtist = track.artistName || artist;
                  onOpenItem({
                    type: "song",
                    id:
                      track.trackId ||
                      track.externalUrl ||
                      `${trackArtist}:${track.name}`,
                    trackId: track.trackId,
                    name: track.name,
                    artist: trackArtist,
                    artistName: trackArtist,
                    imageUrl,
                    externalUrl: track.externalUrl,
                    featuredArtists: track.featuredArtists,
                    durationMs: track.durationMs,
                    length: formatTrackDuration(track.durationMs),
                    collectionId: track.collectionId,
                    collectionName: track.collectionName,
                    collectionArtistName: track.collectionArtistName,
                    collectionType: track.collectionType,
                    albumType: track.albumType,
                    trackCount: track.trackCount,
                    releaseDate: track.releaseDate,
                    primaryGenreName: track.primaryGenreName,
                    genres:
                      track.genres ||
                      (track.primaryGenreName ? [track.primaryGenreName] : []),
                    tags:
                      track.tags ||
                      (track.primaryGenreName ? [track.primaryGenreName] : []),
                    collectionViewUrl: track.collectionViewUrl,
                    country: track.country,
                    isExplicit: track.isExplicit,
                  });
                }}
              >
                {track.name}
                {track.isExplicit && (
                  <span className="explicit-badge" aria-label="Explicit lyrics">
                    E
                  </span>
                )}
              </button>
              {track.featuredArtists?.length > 0 && (
                <span className="modal-track-features">
                  feat. {track.featuredArtists.join(", ")}
                </span>
              )}
            </div>
            {formatTrackDuration(track.durationMs) && (
              <time className="modal-track-duration">
                {formatTrackDuration(track.durationMs)}
              </time>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

// Keep external provider navigation distinct from the app's internal results action.
export function ModalActions({ externalUrl, onNavigate, displayItem }) {
  const isMusicItem = ["artist", "album", "song", "music"].includes(
    displayItem?.type,
  );
  const itemName = displayItem?.name || displayItem?.title || "";

  return (
    <div className="modal-actions">
      {externalUrl &&
        (isMusicItem ? (
          <MusicProviderLink
            className="modal-external-btn"
            name={itemName}
            artist={displayItem?.artist || ""}
            originalUrl={externalUrl}
          >
            See More ↗
          </MusicProviderLink>
        ) : (
          <a
            className="modal-external-btn"
            href={externalUrl}
            target="_blank"
            rel="noreferrer"
          >
            See More ↗
          </a>
        ))}
      {displayItem?.type === "book" && !displayItem.shelf && itemName && (
        <BookProviderLink item={displayItem} />
      )}
      <button className="modal-action-btn" onClick={onNavigate}>
        See Similar Results →
      </button>
    </div>
  );
}
