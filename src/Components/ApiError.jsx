import "./ApiError.css";

function getErrorGuidance(error) {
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
  ].find(([key]) => normalized.includes(key))?.[1];
  const status = Number(message.match(/\b([1-5]\d{2})\b/)?.[1]) || null;

  if ((provider === "iTunes" || provider === "Apple Music") && status === 403) {
    return {
      title: "Apple’s catalog is temporarily limiting searches",
      description:
        "The catalog refused this request (HTTP 403), which can happen after several searches in a short time.",
      resolution:
        "Wait a few minutes before trying again, and avoid submitting repeated searches.",
    };
  }

  if (status === 429) {
    return {
      title: "Too many requests",
      description: `${provider || "The search service"} is temporarily rate-limiting requests.`,
      resolution:
        "Wait a few minutes before retrying. Repeated submissions may extend the limit.",
    };
  }

  if (status >= 500) {
    return {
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
    return {
      title: "Couldn’t connect to the search service",
      description:
        "The request may have been interrupted by your connection or a browser extension.",
      resolution:
        "Check your internet connection, disable any content blocker for this site, and try again.",
    };
  }

  if (status === 400 || status === 404) {
    return {
      title: "The search service couldn’t find that request",
      description: `The service returned an error (HTTP ${status}).`,
      resolution:
        "Check the spelling and try a shorter search using the album or artist name.",
    };
  }

  return {
    title: "The search couldn’t be completed",
    description: provider
      ? `${provider} returned an unexpected response.`
      : "An unexpected error interrupted the search.",
    resolution:
      "Try a shorter query or submit again in a few minutes.",
  };
}

export default function ApiError({ error, onRetry, compact = false }) {
  const guidance = getErrorGuidance(error);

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
        <p>{guidance.description}</p>
        <p className="api-error-resolution">
          <strong>What to do:</strong> {guidance.resolution}
        </p>
        {onRetry && (
          <button className="api-error-retry" type="button" onClick={onRetry}>
            Try again
          </button>
        )}
      </div>
    </section>
  );
}
