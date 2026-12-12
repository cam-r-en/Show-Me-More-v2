import {
  siApplemusic,
  siDeezer,
  siSoundcloud,
  siSpotify,
  siYoutubemusic,
  siGenius,
} from "simple-icons";
import { createPortal } from "react-dom";
import { useEffect, useRef, useState } from "react";
import "./MusicProviderLink.css";

const MUSIC_PROVIDERS = [
  {
    id: "youtube",
    name: "YouTube Music",
    icon: siYoutubemusic,
    searchUrl: (query) =>
      `https://music.youtube.com/search?q=${encodeURIComponent(query)}`,
  },
  {
    id: "apple",
    name: "Apple Music",
    icon: siApplemusic,
    searchUrl: (query) =>
      `https://music.apple.com/us/search?term=${encodeURIComponent(query)}`,
  },
  {
    id: "spotify",
    name: "Spotify",
    icon: siSpotify,
    searchUrl: (query) =>
      `https://open.spotify.com/search/${encodeURIComponent(query)}`,
  },
  {
    id: "deezer",
    name: "Deezer",
    icon: siDeezer,
    searchUrl: (query) =>
      `https://www.deezer.com/search/${encodeURIComponent(query)}`,
  },
  {
    id: "soundcloud",
    name: "SoundCloud",
    icon: siSoundcloud,
    searchUrl: (query) =>
      `https://soundcloud.com/search?q=${encodeURIComponent(query)}`,
  },
];

function getProviderUrl(provider, query, originalUrl) {
  let hostname = "";
  try {
    hostname = new URL(originalUrl).hostname;
  } catch {
    // Search the selected provider if the supplied URL is not a valid URL.
  }

  if (
    (provider.id === "apple" &&
      ["music.apple.com", "itunes.apple.com"].includes(hostname)) ||
    (provider.id === "spotify" && hostname === "open.spotify.com")
  ) {
    return originalUrl;
  }

  return provider.searchUrl(query);
}

export default function MusicProviderLink({
  name,
  artist = "",
  originalUrl = "",
  className = "",
  ariaLabel,
  children,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef(null);
  const firstOptionRef = useRef(null);
  const title = name || artist || "this selection";
  const query = [name, artist].filter(Boolean).join(" ");

  useEffect(() => {
    if (!isOpen) return undefined;

    firstOptionRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

  const closeChooser = () => {
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`music-provider-trigger ${className}`.trim()}
        aria-label={ariaLabel || `Choose a music service for ${title}`}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(true)}
      >
        {children}
      </button>
      {isOpen &&
        createPortal(
          <div className="music-provider-overlay" onClick={closeChooser}>
            <section
              className="music-provider-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="music-provider-title"
              onClick={(event) => event.stopPropagation()}
            >
              <button
                type="button"
                className="music-provider-close"
                aria-label="Close music service choices"
                onClick={closeChooser}
              >
                {"×"}
              </button>
              <p className="music-provider-eyebrow">LISTEN YOUR WAY</p>
              <h2 className="music-provider-title" id="music-provider-title">
                {title}
              </h2>
              <p className="music-provider-prompt">Choose a music service</p>
              <div className="music-provider-options">
                {MUSIC_PROVIDERS.map((provider, index) => (
                  <a
                    key={provider.id}
                    ref={index === 0 ? firstOptionRef : undefined}
                    className="music-provider-option"
                    style={{
                      "--provider-accent": `#${provider.icon.hex}`,
                    }}
                    href={getProviderUrl(provider, query, originalUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={closeChooser}
                  >
                    <span className="music-provider-mark" aria-hidden="true">
                      <svg viewBox="0 0 24 24" focusable="false">
                        <path d={provider.icon.path} />
                      </svg>
                    </span>
                    <span>{provider.name}</span>
                  </a>
                ))}
              </div>
              <div className="genius-section">
                <p className="genius-heading">Lyrics & annotations</p>
                <a
                  className="music-provider-option"
                  style={{ "--provider-accent": `#${siGenius.hex}` }}
                  href={`https://genius.com/search?q=${encodeURIComponent(query)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={closeChooser}
                >
                  <span className="music-provider-mark" aria-hidden="true">
                    <svg viewBox="0 0 24 24" focusable="false">
                      <path d={siGenius.path} />
                    </svg>
                  </span>
                  <span>Search Genius</span>
                </a>
              </div>
            </section>
          </div>,
          document.body,
        )}
    </>
  );
}
