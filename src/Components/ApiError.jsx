import "./ApiError.css";

export function ErrorMaintenanceNote() {
  return (
    <span className="error-maintenance-note">
      The web designer could also be working on the site right now :)
    </span>
  );
}

export function AlternativeMediaNote({ category, fallback = false }) {
  const alternatives = {
    music: "Game and book searches",
    games: "Music and book searches",
    books: "Music and game searches",
  };
  const alternative = alternatives[category?.toLowerCase()] ||
    (fallback ? "Other sections" : null);

  return alternative ? (
    <p className="api-error-alternative">
      {alternative} may still work; their availability has not been checked.
    </p>
  ) : null;
}

function getErrorDetails(error) {
  const message =
    typeof error === "string" ? error : error?.message || String(error);
  const normalized = message.toLowerCase();
  const provider = [
    ["itunes", "iTunes"],
    ["apple", "Apple Music"],
    ["spotify", "Spotify"],
    ["rawg", "RAWG"],
    ["wikipedia", "Wikipedia"],
    ["musicbrainz", "MusicBrainz"],
    ["deezer", "Deezer"],
    ["open library", "Open Library"],
    ["anilist", "AniList"],
  ].find(([key]) => normalized.includes(key))?.[1];
  const status = Number(message.match(/\b([1-5]\d{2})\b/)?.[1]) || null;

  if (normalized.includes("multiple artists are named")) {
    return {
      provider,
      title: "Multiple artists share that name",
      description: "The search needs a specific artist to avoid mixing their details.",
      resolution: "Go back and choose the intended artist from the suggestions.",
    };
  }

  if (normalized.includes("missing rawg api key")) {
    return {
      provider,
      title: "Game search is not configured",
      description: "The RAWG service key is missing.",
      resolution: "The site administrator needs to configure the game service.",
    };
  }

  if (normalized.includes("rawg could not find these developers")) {
    return {
      provider,
      title: "Some selected developers could not be found",
      description: "RAWG could not match one or more selected developers or publishers.",
      resolution: "Go back and try different developer or publisher filters.",
    };
  }

  if ((provider === "iTunes" || provider === "Apple Music") && status === 403) {
    return {
      provider,
      title: "Apple’s catalog refused this request",
      description:
        "The catalog refused this request (HTTP 403), which can happen after several searches in a short time.",
      resolution:
        "Wait a few minutes before trying again, and avoid submitting repeated searches.",
    };
  }

  if (provider === "RAWG" && status === 429) {
    return {
      provider,
      title: "Game content is temporarily unavailable",
      description:
        "RAWG is limiting requests. Its request allowance may have been used up.",
      resolution:
        "Please check back later; game content may return when the limit resets. Avoid repeated refreshes or retries in the meantime.",
    };
  }

  if (status === 429) {
    return {
      provider,
      title: "Too many requests",
      description: `${provider || "The search service"} is temporarily rate-limiting requests.`,
      resolution:
        "Wait a few minutes before retrying. Repeated submissions may extend the limit.",
    };
  }

  if (status >= 500) {
    return {
      provider,
      title: `${provider || "The search service"} is temporarily unavailable`,
      description: `The service returned an error (HTTP ${status}).`,
      resolution:
        "Wait a little and try again. If it continues, check back later.",
    };
  }

  if (
    status === 401 ||
    (status === 403 && ["Spotify", "RAWG"].includes(provider))
  ) {
    return {
      provider,
      title: `${provider || "The service"} could not authorize this request`,
      description: `The service rejected the request (HTTP ${status}).`,
      resolution:
        "Try again later. If the problem persists, the site administrator may need to update the service configuration.",
    };
  }

  if (
    normalized.includes("failed to fetch") ||
    normalized.includes("networkerror") ||
    normalized.includes("network error") ||
    normalized.includes("load failed") ||
    normalized.includes("timed out") ||
    normalized.includes("timeout")
  ) {
    if (provider === "RAWG") {
      return {
        provider,
        title: "Game content is temporarily unavailable",
        description:
          "The site couldn't connect to RAWG. Its request allowance may have been used up, the service may be down, or a connection or browser extension may be blocking the request.",
        resolution:
          "Please check back later. If the request limit has been reached, game content may return when it resets. Avoid repeated refreshes or retries in the meantime.",
      };
    }
    return {
      provider,
      title: "Couldn’t connect to the search service",
      description: `${provider || "The service"} may be unavailable, or the request may have been interrupted by a network problem or browser extension.`,
      resolution:
        "Check your internet connection, disable any content blocker for this site, and try again.",
    };
  }

  if (status === 400 || status === 404) {
    return {
      provider,
      title: "The search service couldn’t find that request",
      description: `The service returned an error (HTTP ${status}).`,
      resolution:
        "Check your search or filters and try again.",
    };
  }

  return {
    provider,
    title: "The search couldn’t be completed",
    description: provider
      ? `${provider} returned an unexpected response.`
      : "An unexpected error interrupted the search.",
    resolution:
      "Try a shorter query or submit again in a few minutes.",
  };
}

export default function ApiError({ error, onRetry, compact = false, category, context }) {
  const guidance = getErrorDetails(error);
  const media = category?.toLowerCase();
  const affected = media === "games" ? "Game search" : media === "music" ? "Music search" : media === "books" ? "Book search" : "Search";

  return (
    <section
      className={`api-error${compact ? " api-error--compact" : ""}`}
      role="alert"
    >
      <span className="api-error-mark" aria-hidden="true">
        !
      </span>
      <div className="api-error-content">
        <h2>{guidance.title}</h2>
        <p>
          <strong>Where:</strong> {context || affected}
          {guidance.provider ? ` — ${guidance.provider}` : " — service not identified"}.
        </p>
        <p>{guidance.description}</p>
        <p className="api-error-resolution">
          <strong>What to do:</strong> {guidance.resolution}
        </p>
        <AlternativeMediaNote category={category} />
        <ErrorMaintenanceNote />
        {onRetry && (
          <button className="api-error-retry" type="button" onClick={onRetry}>
            Try again
          </button>
        )}
      </div>
    </section>
  );
}
