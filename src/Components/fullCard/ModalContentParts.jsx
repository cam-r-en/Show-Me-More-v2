import { FALLBACK_GAME_IMAGE } from "../itemResults/gameResults.js";
import { formatTrackDuration } from "./utility.js";

const defaultSongCover = `${import.meta.env.BASE_URL}imgs/Default%20%5BSongs%5D.png`;

// Render the preformatted label/value pairs prepared by the utility module.
export function ModalDetailsList({ details }) {
  return (
    <div className="modal-details">
      {details.map(({ label, value }) => (
        <p key={label}>
          <strong>{label}:</strong> {value}
        </p>
      ))}
    </div>
  );
}

// Build type-specific lists for the modal; game cards link to RAWG instead of Spotify.
export function FeaturedContent({ displayItem }) {
  const sections = [];

  if (displayItem.type === "artist") {
    if (displayItem.topTracks.length > 0) {
      sections.push({ title: "Top Tracks", items: displayItem.topTracks });
    }
    if (displayItem.topAlbums.length > 0) {
      sections.push({ title: "Top Albums", items: displayItem.topAlbums });
    }
  }

  // The game-series endpoint is filtered before these entries reach the modal.
  if (displayItem.type === "game" && displayItem.seriesGames.length > 0) {
    sections.push({
      title: "Games in This Series",
      items: displayItem.seriesGames,
    });
  }

  // Console cards show a short list of games exclusive to that console family.
  if (
    displayItem.type === "console" &&
    displayItem.exclusiveGames.length > 0
  ) {
    sections.push({
      title: "Popular Exclusives",
      items: displayItem.exclusiveGames,
    });
  }

  if (!sections.length) return null;

  return (
    <div className="modal-featured-content">
      {sections.map(({ title, items }) => (
        <section key={title}>
          <h4>{title}</h4>
          <ul className="modal-cover-grid">
            {items.map((entry, index) => {
              const imageUrl =
                entry.imageUrl ||
                (entry.type === "game" ? FALLBACK_GAME_IMAGE : "");
              return (
                <li key={entry.spotifyUrl || entry.externalUrl || `${entry.name}-${index}`}>
                  {(imageUrl || entry.spotifyUrl) && (
                    <img
                      src={imageUrl || defaultSongCover}
                      alt={`${entry.name} cover`}
                      className={!imageUrl ? "modal-cover-placeholder" : ""}
                      loading="lazy"
                      decoding="async"
                    />
                  )}
                  {entry.spotifyUrl || entry.externalUrl ? (
                    <a
                      className={
                        entry.spotifyUrl
                          ? "spotify-item-title"
                          : "featured-game-title"
                      }
                      href={entry.spotifyUrl || entry.externalUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {entry.name}
                    </a>
                  ) : (
                    <span className="featured-game-title">{entry.name}</span>
                  )}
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
export function AlbumTracklist({ tracks = [] }) {
  if (!tracks.length) return null;

  return (
    <section className="modal-tracklist">
      <h4>Tracklist</h4>
      <ol>
        {tracks.map((track, index) => (
          <li key={track.externalUrl || `${track.name}-${index}`}>
            <div className="modal-track-details">
              {track.externalUrl ? (
                <a
                  className="modal-track-title"
                  href={track.externalUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  {track.name}
                </a>
              ) : (
                <span className="modal-track-title">{track.name}</span>
              )}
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
export function ModalActions({ externalUrl, onNavigate }) {
  return (
    <div className="modal-actions">
      {externalUrl && (
        <a className="modal-external-btn" href={externalUrl} target="_blank" rel="noreferrer">
          See More ↗
        </a>
      )}
      <button className="modal-action-btn" onClick={onNavigate}>
        See Similar Results →
      </button>
    </div>
  );
}