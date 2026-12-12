import {
  normalizeMusicName,
  parseTrackCredits,
  splitArtistCredits,
} from "../utility.js";
import { cachedCatalogValue, cachedPublicResponse } from "../../catalogCache.js";
import { fetchWithTimeout } from "../../requestQueue.js";
import { fetchAppleCatalog } from "./appleCatalog.js";

const deezerRelatedArtistCache = new Map();
const deezerArtistImageCache = new Map();
const deezerArtistSearchCache = new Map();
const deezerArtistAlbumsCache = new Map();
const deezerArtistTopTracksCache = new Map();
const musicBrainzAlbumTagCache = new Map();
const musicBrainzSongCreditCache = new Map();
const musicBrainzLabelCache = new Map();
const deezerRequestQueue = [];
const DEEZER_REQUEST_INTERVAL_MS = 600;
const DEEZER_MAX_CONCURRENT_REQUESTS = 1;
const DEEZER_MAX_RATE_LIMIT_RETRIES = 2;
const DEEZER_FAILURE_COOLDOWN_MS = 30000;
const DEEZER_MAX_AMBIGUOUS_ARTISTS = 5;
const MUSICBRAINZ_REQUEST_INTERVAL_MS = 1100;
const MUSICBRAINZ_MAX_RETRIES = 2;
const MUSICBRAINZ_FAILURE_COOLDOWN_MS = 30000;
let deezerJsonpSequence = 0;
let deezerActiveRequests = 0;
let deezerNextRequestAt = 0;
let deezerQueueTimer = null;
let deezerConsecutiveFailures = 0;
let deezerUnavailableUntil = 0;
let musicBrainzRequestQueue = Promise.resolve();
let musicBrainzNextRequestAt = 0;
let musicBrainzUnavailableUntil = 0;

function getRetryAfterMs(value) {
  if (!value) return 0;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const retryAt = Date.parse(value);
  return Number.isNaN(retryAt) ? 0 : Math.max(0, retryAt - Date.now());
}

function createMusicBrainzRequestError(requestLabel, status, retryable) {
  const statusText = status ? `: ${status}` : "";
  const failureText = retryable ? "failed after retries" : "failed";
  const error = new Error(
    `MusicBrainz ${requestLabel} ${failureText}${statusText}`,
  );
  error.name = "MusicBrainzRequestError";
  error.status = status;
  error.retryable = retryable;
  return error;
}

function fetchMusicBrainzJson(url, requestLabel, signal) {
  const parsed = new URL(url);
  const entity = parsed.pathname.split("/").filter(Boolean).at(-1);
  const resultField = {
    artist: "artists",
    recording: "recordings",
    release: "releases",
    "release-group": "release-groups",
  }[entity];
  return cachedCatalogValue(
    `musicbrainz:${url}`,
    () => requestMusicBrainzJson(url, requestLabel, signal),
    {
      signal,
      validate: (data) => data && typeof data === "object" && !Array.isArray(data) &&
        !data.error && (parsed.searchParams.has("query")
          ? !!resultField && Array.isArray(data[resultField])
          : typeof data.id === "string"),
    },
  );
}

function requestMusicBrainzJson(url, requestLabel, signal) {
  const request = musicBrainzRequestQueue.then(async () => {
    for (let attempt = 0; attempt <= MUSICBRAINZ_MAX_RETRIES; attempt++) {
      if (signal?.aborted) throw new DOMException("Request cancelled.", "AbortError");
      if (Date.now() < musicBrainzUnavailableUntil) {
        throw createMusicBrainzRequestError(requestLabel, null, true);
      }
      const delay = musicBrainzNextRequestAt - Date.now();
      if (delay > 0) {
        await new Promise((resolve) => setTimeout(resolve, delay));
      }

      if (signal?.aborted) throw new DOMException("Request cancelled.", "AbortError");
      musicBrainzNextRequestAt = Date.now() + MUSICBRAINZ_REQUEST_INTERVAL_MS;
      let response;
      try {
        response = await fetchWithTimeout(url, {
          headers: { Accept: "application/json" },
          signal,
        });
      } catch {
        if (signal?.aborted) throw new DOMException("Request cancelled.", "AbortError");
        if (attempt === MUSICBRAINZ_MAX_RETRIES) {
          musicBrainzUnavailableUntil = Date.now() + MUSICBRAINZ_FAILURE_COOLDOWN_MS;
          throw createMusicBrainzRequestError(requestLabel, null, true);
        }
        await new Promise((resolve) =>
          setTimeout(resolve, 1000 * 2 ** attempt),
        );
        continue;
      }

      if (response.ok) return response.json();

      const retryableStatus = [429, 500, 502, 503, 504].includes(
        response.status,
      );
      if (!retryableStatus || attempt === MUSICBRAINZ_MAX_RETRIES) {
        if (retryableStatus) musicBrainzUnavailableUntil = Date.now() + MUSICBRAINZ_FAILURE_COOLDOWN_MS;
        throw createMusicBrainzRequestError(
          requestLabel,
          response.status,
          retryableStatus,
        );
      }

      const retryDelay = Math.max(
        getRetryAfterMs(response.headers.get("Retry-After")),
        1000 * 2 ** attempt,
      );
      await new Promise((resolve) =>
        setTimeout(resolve, Math.max(
          retryDelay,
          musicBrainzNextRequestAt - Date.now(),
        )),
      );
    }
    throw createMusicBrainzRequestError(requestLabel, null, true);
  });
  musicBrainzRequestQueue = request.catch(() => {});
  return request;
}

// Match Apple IDs directly to Wikidata entities; never infer a profile from a name.
export async function fetchVerifiedArtistProfiles(artistIds, { signal } = {}) {
  const ids = [...new Set(artistIds.map(String).filter((id) => /^\d+$/.test(id)))].sort();
  if (!ids.length) return {};
  const query = `SELECT ?appleId ?artist ?article WHERE {
    VALUES ?appleId { ${ids.map((id) => `"${id}"`).join(" ")} }
    ?artist wdt:P2850 ?appleId.
    OPTIONAL { ?article schema:about ?artist; schema:isPartOf <https://en.wikipedia.org/>. }
  }`;
  const params = new URLSearchParams({ query, format: "json" });
  const url = `https://query.wikidata.org/sparql?${params}`;
  const isValid = (body) => Array.isArray(body?.results?.bindings) &&
    body.results.bindings.every((row) =>
      ids.includes(row.appleId?.value) &&
      /^https?:\/\/www\.wikidata\.org\/entity\/Q\d+$/.test(row.artist?.value || "") &&
      (!row.article || /^https:\/\/en\.wikipedia\.org\/wiki\/.+/.test(row.article.value || "")),
    );
  const data = await cachedCatalogValue(`wikidata-artists:${ids.join(",")}`, async () => {
    const response = await fetchWithTimeout(url, { signal }, 6000);
    if (!response.ok) throw new Error(`Wikidata artist lookup failed (HTTP ${response.status})`);
    const body = await response.json();
    if (!isValid(body)) throw new Error("Wikidata returned invalid artist results.");
    return body;
  }, { signal, validate: isValid });
  const matches = new Map();
  for (const row of data.results.bindings) {
    const id = row.appleId?.value;
    const entity = row.artist?.value?.match(/^https?:\/\/www\.wikidata\.org\/entity\/(Q\d+)$/)?.[1];
    if (!ids.includes(id) || !entity) continue;
    const entries = matches.get(id) || new Map();
    const articles = entries.get(entity) || new Set();
    const article = row.article?.value;
    if (article?.startsWith("https://en.wikipedia.org/wiki/")) articles.add(article);
    entries.set(entity, articles);
    matches.set(id, entries);
  }
  const profiles = {};
  for (const [id, entities] of matches) {
    if (entities.size !== 1) continue;
    const [entity, articles] = [...entities][0];
    if (articles.size !== 1) continue;
    profiles[id] = { wikidataId: entity, articleUrl: [...articles][0] };
  }
  return profiles;
}

export async function fetchVerifiedArtistDetails(artistId, { signal, profile } = {}) {
  const id = String(artistId || "");
  const verified = profile || (await fetchVerifiedArtistProfiles([id], { signal }))[id];
  if (!verified) return null;
  const title = verified.articleUrl.slice("https://en.wikipedia.org/wiki/".length);
  const summaryUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${title}`;
  const summary = await cachedCatalogValue(`verified-artist-summary:${summaryUrl}:${verified.wikidataId}`, async () => {
    const response = await fetchWithTimeout(summaryUrl, { signal }, 6000);
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Wikipedia artist summary failed (HTTP ${response.status})`);
    return response.json();
  }, {
    signal,
    validate: (data) => data?.type === "standard" && data.wikibase_item === verified.wikidataId,
  });
  if (summary?.type !== "standard" || summary.wikibase_item !== verified.wikidataId) return null;
  return {
    wikidataArtistId: verified.wikidataId,
    bio: summary.extract || "",
    bioSourceUrl: summary.content_urls?.desktop?.page || "",
    imageUrl: summary.thumbnail?.source || "",
  };
}

function matchesMusicBrainzArtistCredit(artistCredit = [], artistName) {
  const selectedArtists = splitArtistCredits(artistName).map(
    normalizeMusicName,
  );
  const fullCredit = normalizeMusicName(
    artistCredit
      .map((credit) => `${credit.name || credit.artist?.name || ""}${credit.joinphrase || ""}`)
      .join(""),
  );
  return (
    fullCredit === normalizeMusicName(artistName) ||
    artistCredit.some((credit) =>
      selectedArtists.includes(
        normalizeMusicName(credit.artist?.name || credit.name || ""),
      ),
    )
  );
}

export async function fetchMusicBrainzArtistLabels(artistName) {
  if (!artistName) return [];

  const cacheKey = `artist::${normalizeMusicName(artistName)}`;
  if (!musicBrainzLabelCache.has(cacheKey)) {
    const request = (async () => {
      const params = new URLSearchParams({
        query: `artist:"${artistName.replace(/["\\]/g, "\\$&")}"`,
        fmt: "json",
        limit: "10",
      });
      const searchResults = await fetchMusicBrainzJson(
        `https://musicbrainz.org/ws/2/artist/?${params.toString()}`,
        "artist label search",
      );
      const artist = (searchResults.artists || []).find(
        (candidate) =>
          normalizeMusicName(candidate.name) ===
          normalizeMusicName(artistName),
      );
      if (!artist?.id) return [];

      const detailsParams = new URLSearchParams({
        inc: "label-rels",
        fmt: "json",
      });
      const details = await fetchMusicBrainzJson(
        `https://musicbrainz.org/ws/2/artist/${encodeURIComponent(artist.id)}?${detailsParams.toString()}`,
        "artist label details",
      );
      return [
        ...new Set(
          (details.relations || [])
            .map((relation) => relation.label?.name)
            .filter(Boolean),
        ),
      ];
    })().catch((error) => {
      musicBrainzLabelCache.delete(cacheKey);
      throw error;
    });
    musicBrainzLabelCache.set(cacheKey, request);
  }

  return musicBrainzLabelCache.get(cacheKey);
}

export async function fetchMusicBrainzAlbumLabels(
  albumName,
  artistName,
  country = "",
) {
  if (!albumName || !artistName) return [];

  const cacheKey = [
    "album",
    normalizeMusicName(albumName),
    normalizeMusicName(artistName),
    String(country).toUpperCase(),
  ].join("::");
  if (!musicBrainzLabelCache.has(cacheKey)) {
    const request = (async () => {
      const params = new URLSearchParams({
        query: `release:"${albumName.replace(/["\\]/g, "\\$&")}" AND artist:"${artistName.replace(/["\\]/g, "\\$&")}"`,
        fmt: "json",
        limit: "10",
      });
      const searchResults = await fetchMusicBrainzJson(
        `https://musicbrainz.org/ws/2/release/?${params.toString()}`,
        "album label search",
      );
      const releases = (searchResults.releases || [])
        .filter(
          (release) =>
            normalizeMusicName(release.title) ===
              normalizeMusicName(albumName) &&
            matchesMusicBrainzArtistCredit(
              release["artist-credit"] || [],
              artistName,
            ),
        )
        .sort(
          (left, right) =>
            Number(right.status === "Official") * 2 +
            Number(Boolean(country && right.country === country)) -
            (Number(left.status === "Official") * 2 +
              Number(Boolean(country && left.country === country))),
        );

      for (const candidate of releases.slice(0, 3)) {
        const detailsParams = new URLSearchParams({
          inc: "labels",
          fmt: "json",
        });
        const details = await fetchMusicBrainzJson(
          `https://musicbrainz.org/ws/2/release/${encodeURIComponent(candidate.id)}?${detailsParams.toString()}`,
          "album label details",
        );
        const labels = [
          ...new Set(
            (details["label-info"] || [])
              .map((labelInfo) => labelInfo.label?.name)
              .filter(Boolean),
          ),
        ];
        if (labels.length) return labels;
      }

      return [];
    })().catch((error) => {
      musicBrainzLabelCache.delete(cacheKey);
      throw error;
    });
    musicBrainzLabelCache.set(cacheKey, request);
  }

  return musicBrainzLabelCache.get(cacheKey);
}

// iTunes catalog search and lookup.
async function fetchItunes(url, signal) {
  try {
    return await fetchAppleCatalog(url, signal);
  } catch (error) {
    if (error?.name === "AbortError" || error?.message?.includes("iTunes request failed:")) throw error;
    console.warn("iTunes network request failed:", error);
    throw new Error("iTunes network error. Check your connection and try again.");
  }
}

async function parseItunesResponse(response) {
  try {
    return await response.json();
  } catch (error) {
    console.warn("iTunes returned an invalid response:", error);
    throw new Error("iTunes returned an invalid response.");
  }
}

// Query Apple's public catalog without requiring an API key.
export async function searchItunes(entity, term, options = {}) {
  const params = new URLSearchParams({
    term,
    entity,
    limit: String(options.limit ?? 50),
    offset: String(options.offset ?? 0),
  });
  if (options.attribute) params.set("attribute", options.attribute);

  const response = await fetchItunes(
    `https://itunes.apple.com/search?${params.toString()}`,
    options.signal,
  );
  if (!response.ok) {
    throw new Error(`iTunes search failed: ${response.status}`);
  }

  const data = await parseItunesResponse(response);
  return {
    items: data.results || [],
    total: Number(data.resultCount) || 0,
  };
}

// Look up every item associated with a specific iTunes artist or album ID.
export async function lookupItunes(id, entity, options = {}) {
  const params = new URLSearchParams({
    id: String(id),
    entity,
    limit: String(options.limit ?? 50),
  });
  if (options.country) params.set("country", options.country);

  const response = await fetchItunes(
    `https://itunes.apple.com/lookup?${params.toString()}`,
    options.signal,
  );
  if (!response.ok) {
    throw new Error(`iTunes lookup failed: ${response.status}`);
  }

  const data = await parseItunesResponse(response);
  return data.results || [];
}

// Find a relevant Wikipedia article and return its extract, attribution URL, and artwork.
export async function fetchWikipediaSummary(
  searchTerm,
  preferredTitle,
  contextTerm = "",
  {
    matchAnyContext = false,
    requireContext = false,
    requireExactTitle = false,
    searchLimit = 5,
    signal,
  } = {},
) {
  const params = new URLSearchParams({
    action: "query",
    list: "search",
    srsearch: searchTerm,
    format: "json",
    origin: "*",
    srlimit: String(searchLimit),
  });
  const searchUrl = `https://en.wikipedia.org/w/api.php?${params.toString()}`;
  const response = await cachedPublicResponse(searchUrl, () => fetch(searchUrl, { signal }), signal);
  if (!response.ok) {
    throw new Error(`Wikipedia search failed: ${response.status}`);
  }

  const data = await response.json();
  const preferred = normalizeMusicName(preferredTitle || searchTerm);
  const matchesPreferredTitle = (title) => {
    const fullTitle = normalizeMusicName(title || "");
    if (fullTitle === preferred) return true;
    const disambiguated = (title || "").match(/^(.+?)\s+\(([^()]+)\)\s*$/);
    return Boolean(
      disambiguated &&
      normalizeMusicName(disambiguated[1]) === preferred &&
      /\b(musician|rapper|singer|songwriter|band|vocalist|producer|composer|dj)\b/i.test(
        disambiguated[2],
      ),
    );
  };
  const contextWords = contextTerm
    .toLowerCase()
    .split(/\s+/)
    .map(normalizeMusicName)
    .filter(Boolean);
  const matchesContext = (text) => {
    if (contextWords.length === 0) return false;
    const matches = contextWords.map((word) => text.includes(word));
    return matchAnyContext ? matches.some(Boolean) : matches.every(Boolean);
  };
  const candidates = (data.query?.search || [])
    .map((result) => {
      const title = normalizeMusicName(result.title);
      const snippet = normalizeMusicName(
        (result.snippet || "").replace(/<[^>]*>/g, " "),
      );
      const titleRelevance =
        title === preferred
          ? 2
          : requireExactTitle
            ? Number(matchesPreferredTitle(result.title))
            : title.startsWith(preferred)
              ? 1
              : 0;
      const contextRelevance = matchesContext(title)
        ? 4
        : matchesContext(snippet)
          ? 2
          : 0;
      return {
        result,
        titleRelevance,
        relevance: titleRelevance + contextRelevance,
        contextRelevance,
      };
    })
    .filter(
      (candidate) =>
        candidate.titleRelevance > 0 &&
        (!requireContext || candidate.contextRelevance > 0),
    )
    .sort((left, right) => right.relevance - left.relevance);

  for (const { result } of candidates) {
    const title = result.title.replace(/ /g, "_");
    const summaryUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`;
    const summaryResponse = await cachedPublicResponse(summaryUrl, () => fetch(summaryUrl, { signal }), signal);
    if (summaryResponse.status === 404) continue;
    if (!summaryResponse.ok) {
      throw new Error(`Wikipedia summary failed: ${summaryResponse.status}`);
    }

    const summary = await summaryResponse.json();
    if (
      summary.type === "standard" &&
      summary.extract &&
      (!requireExactTitle || matchesPreferredTitle(summary.title))
    ) {
      return {
        bio: summary.extract,
        bioSourceUrl: summary.content_urls?.desktop?.page,
        imageUrl: summary.thumbnail?.source || "",
      };
    }
  }
  return {};
}

export async function fetchWikipediaArtistSummary(artistName, { signal } = {}) {
  const artistContext =
    "musician rapper singer songwriter band vocalist producer composer dj";
  const searchNames = [
    ...new Set([
      artistName,
      artistName.replace(/\$/g, "s").replace(/!/g, "i"),
    ]),
  ];

  for (const searchName of searchNames) {
    const searchTerms = [...new Set([searchName, `${searchName} musician`])];
    for (const searchTerm of searchTerms) {
      const details = await fetchWikipediaSummary(
        searchTerm,
        searchName,
        artistContext,
        {
          matchAnyContext: true,
          requireContext: true,
          requireExactTitle: true,
          searchLimit: 20,
          signal,
        },
      );
      if (details.bio || details.imageUrl) return details;
    }
  }

  return {};
}

// Search Spotify for a title/artist pair; return artwork and a direct URL only
// when the provider confirms an exact title and artist match.
export const searchSpotifyItem = async (type, name, artistName, token) => {
  const fallbackUrl = `https://open.spotify.com/search/${encodeURIComponent(`${name}${artistName}`)}`;
  if (!token) return { matched: false, url: fallbackUrl, imageUrl: "" };

  try {
    const params = new URLSearchParams({
      q: `${type}:${name} artist:${artistName}`,
      type,
      limit: "10",
    });
    const url = `https://api.spotify.com/v1/search?${params.toString()}`;
    const response = await cachedPublicResponse(url, () =>
      fetch(url, { headers: { Authorization: `Bearer ${token}` } }));
    if (!response.ok) return { matched: false, url: fallbackUrl, imageUrl: "" };

    const data = await response.json();
    // Spotify uses separate result collections for tracks and albums.
    const collection = type === "track" ? data.tracks : data.albums;
    const match = collection?.items?.find(
      (candidate) =>
        normalizeMusicName(candidate.name) === normalizeMusicName(name) &&
        (type !== "album" || candidate.total_tracks > 1) &&
        candidate.artists?.some(
          (artist) => normalizeMusicName(artist.name) === normalizeMusicName(artistName),
        ),
    );
    if (!match) return { matched: false, url: fallbackUrl, imageUrl: "" };

    let artistDetails = null;
    const artistId = match.artists?.[0]?.id;
    if (type === "album" && artistId) {
      const artistUrl = `https://api.spotify.com/v1/artists/${encodeURIComponent(artistId)}`;
      artistDetails = await cachedPublicResponse(artistUrl, () =>
        fetch(artistUrl, { headers: { Authorization: `Bearer ${token}` } }))
        .then(async (artistResponse) => {
          if (!artistResponse.ok) {
            console.warn(
              `Spotify artist metadata lookup failed: ${artistResponse.status}`,
            );
            return null;
          }
          return artistResponse.json();
        })
        .catch((error) => {
          console.warn("Spotify artist metadata lookup failed:", error);
          return null;
        });
    }

    // Track covers come from their parent album; album covers are on the album itself.
    return {
      matched: true,
      url: match.external_urls?.spotify || fallbackUrl,
      imageUrl: (type === "track" ? match.album?.images?.[0]?.url : match.images?.[0]?.url) || "",
      albumId: type === "album" ? match.id : null,
      trackCount: type === "album" ? Number(match.total_tracks) || null : null,
      releaseDate: type === "album" ? match.release_date || null : null,
      genres: artistDetails?.genres || [],
    };
  } catch {
    return { matched: false, url: fallbackUrl, imageUrl: "" };
  }
};

// Fetch every Spotify track page for albums without an iTunes track listing.
export async function fetchSpotifyAlbumTracks(albumId, token, { signal } = {}) {
  const tracks = [];
  let nextUrl = `https://api.spotify.com/v1/albums/${encodeURIComponent(albumId)}/tracks?limit=50`;

  while (nextUrl) {
    const response = await cachedPublicResponse(nextUrl, () => fetch(nextUrl, {
      headers: { Authorization: `Bearer ${token}` },
      signal,
    }), signal);
    if (!response.ok) {
      throw new Error(`Spotify album tracks failed: ${response.status}`);
    }

    const data = await response.json();
    tracks.push(...(data.items || []));
    nextUrl = data.next;
  }

  return tracks.map((track) => ({
    name: track.name,
    externalUrl: track.external_urls?.spotify || "",
    durationMs: Number(track.duration_ms) || null,
    artists: (track.artists || []).map((artist) => artist.name),
    explicit: track.explicit,
  }));
}

// Deezer JSONP requests are serialized and matched to verified artist releases.
function fetchDeezerJsonp(endpoint, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const callbackName = `__showMeMoreDeezer${Date.now()}${deezerJsonpSequence++}`;
    const script = document.createElement("script");
    const requestUrl = new URL(endpoint, "https://api.deezer.com");
    let settled = false;

    const cleanup = (timedOut) => {
      clearTimeout(timeoutId);
      if (timedOut) {
        window[callbackName] = () => {};
        setTimeout(() => delete window[callbackName], 30000);
      } else {
        delete window[callbackName];
      }
      script.remove();
    };
    const finish = (error, data) => {
      if (settled) return;
      settled = true;
      cleanup(error?.code === "DEEZER_TIMEOUT");
      if (error) reject(error);
      else resolve(data);
    };
    const timeoutId = setTimeout(() => {
      const error = new Error("Deezer API request timed out.");
      error.code = "DEEZER_TIMEOUT";
      finish(error);
    }, timeoutMs);

    requestUrl.searchParams.set("output", "jsonp");
    requestUrl.searchParams.set("callback", callbackName);
    window[callbackName] = (data) => {
      if (data?.error) {
        const message =
          data.error.message || `error code ${data.error.code || "unknown"}`;
        const error = new Error(`Deezer API request failed: ${message}`);
        error.code = data.error.code;
        finish(error);
        return;
      }
      finish(null, data);
    };
    script.onerror = () => {
      const error = new Error("Could not load the Deezer API response.");
      error.code = "DEEZER_NETWORK";
      finish(error);
    };
    script.src = requestUrl.toString();
    document.head.appendChild(script);
  });
}

function processDeezerRequestQueue() {
  if (
    deezerRequestQueue.length === 0 ||
    deezerActiveRequests >= DEEZER_MAX_CONCURRENT_REQUESTS ||
    deezerQueueTimer
  ) {
    return;
  }

  const delay = deezerNextRequestAt - Date.now();
  if (delay > 0) {
    deezerQueueTimer = setTimeout(() => {
      deezerQueueTimer = null;
      processDeezerRequestQueue();
    }, delay);
    return;
  }

  const request = deezerRequestQueue.shift();
  const { endpoint, timeoutMs, resolve, reject } = request;
  deezerActiveRequests += 1;
  deezerNextRequestAt = Date.now() + DEEZER_REQUEST_INTERVAL_MS;
  fetchDeezerJsonp(endpoint, timeoutMs)
    .then((data) => {
      deezerConsecutiveFailures = 0;
      resolve(data);
    }, (error) => {
      if (
        Number(error.code) === 4 &&
        request.attempt < DEEZER_MAX_RATE_LIMIT_RETRIES
      ) {
        const retryDelay = 2000 * 2 ** request.attempt;
        console.warn(
          `Deezer rate limit reached; retrying in ${retryDelay / 1000}s.`,
          error,
        );
        deezerNextRequestAt = Math.max(
          deezerNextRequestAt,
          Date.now() + retryDelay,
        );
        deezerRequestQueue.unshift({ ...request, attempt: request.attempt + 1 });
      } else {
        const unavailable =
          Number(error.code) === 4 ||
          (["DEEZER_TIMEOUT", "DEEZER_NETWORK"].includes(error.code) &&
            ++deezerConsecutiveFailures >= 2);
        if (unavailable) {
          deezerUnavailableUntil = Date.now() + DEEZER_FAILURE_COOLDOWN_MS;
          deezerConsecutiveFailures = 0;
          console.warn("Deezer is temporarily unavailable; pausing requests.", error);
          const pending = deezerRequestQueue.splice(0);
          pending.forEach(({ reject: rejectPending }) =>
            rejectPending(new Error("Deezer is temporarily unavailable; try again shortly.")),
          );
        }
        reject(error);
      }
    })
    .finally(() => {
      deezerActiveRequests -= 1;
      processDeezerRequestQueue();
    });
  processDeezerRequestQueue();
}

function queueDeezerJsonp(endpoint, timeoutMs) {
  return cachedCatalogValue(
    `deezer:${endpoint}`,
    () => requestDeezerJsonp(endpoint, timeoutMs),
    { validate: (data) => data && typeof data === "object" && !data.error && Array.isArray(data.data) },
  );
}

function requestDeezerJsonp(endpoint, timeoutMs) {
  if (Date.now() < deezerUnavailableUntil) {
    return Promise.reject(
      new Error("Deezer is temporarily unavailable; try again shortly."),
    );
  }
  return new Promise((resolve, reject) => {
    deezerRequestQueue.push({ endpoint, timeoutMs, resolve, reject, attempt: 0 });
    processDeezerRequestQueue();
  });
}

function searchDeezerArtists(artistName) {
  const key = artistName.trim().toLowerCase();
  if (!deezerArtistSearchCache.has(key)) {
    const request = queueDeezerJsonp(
      `/search/artist?q=${encodeURIComponent(artistName)}&limit=10`,
      6000,
    ).catch((error) => {
      deezerArtistSearchCache.delete(key);
      throw error;
    });
    deezerArtistSearchCache.set(key, request);
  }
  return deezerArtistSearchCache.get(key);
}

function getDeezerArtistAlbums(artistId) {
  const key = String(artistId);
  if (!deezerArtistAlbumsCache.has(key)) {
    const request = queueDeezerJsonp(
      `/artist/${encodeURIComponent(artistId)}/albums?limit=100`,
      6000,
    ).catch((error) => {
      deezerArtistAlbumsCache.delete(key);
      throw error;
    });
    deezerArtistAlbumsCache.set(key, request);
  }
  return deezerArtistAlbumsCache.get(key);
}

function getDeezerArtistTopTracks(artistId) {
  const key = String(artistId);
  if (!deezerArtistTopTracksCache.has(key)) {
    const request = queueDeezerJsonp(
      `/artist/${encodeURIComponent(artistId)}/top?limit=100`,
      6000,
    ).catch((error) => {
      deezerArtistTopTracksCache.delete(key);
      throw error;
    });
    deezerArtistTopTracksCache.set(key, request);
  }
  return deezerArtistTopTracksCache.get(key);
}

function getDeezerArtistCandidates(searchResults, artistName) {
  const cacheKey = normalizeMusicName(artistName);
  const matchingArtists = (searchResults.data || []).filter(
    (candidate) =>
      candidate.name && normalizeMusicName(candidate.name) === cacheKey,
  );
  const exactNameMatches = matchingArtists.filter(
    (candidate) =>
      candidate.name.trim().toLowerCase() === artistName.trim().toLowerCase(),
  );
  return exactNameMatches.length ? exactNameMatches : matchingArtists;
}

async function findDeezerArtistByReleases(candidates, artistId, signal) {
  if (
    !artistId ||
    candidates.length === 0 ||
    candidates.length > DEEZER_MAX_AMBIGUOUS_ARTISTS
  ) return null;

  const releases = await lookupItunes(artistId, "album", { limit: 200, signal });
  const releaseKeys = new Set(
    releases
      .filter(
        (release) =>
          release.wrapperType === "collection" &&
          String(release.artistId) === String(artistId) &&
          Number(release.trackCount) > 1 &&
          release.collectionName &&
          /^\d{4}-\d{2}-\d{2}/.test(release.releaseDate || ""),
      )
      .map(
        (release) =>
          `${normalizeMusicName(release.collectionName)}:${release.releaseDate.slice(0, 10)}`,
      ),
  );
  const matches = releaseKeys.size < 2 ? [] : await Promise.all(
    candidates.map(async (candidate) => {
      if (!candidate.id) return null;
      const albums = await getDeezerArtistAlbums(candidate.id);
      const matchingReleases = new Set(
        (albums.data || [])
          .filter(
            (album) =>
              ["album", "ep"].includes(album.record_type) &&
              album.title &&
              /^\d{4}-\d{2}-\d{2}$/.test(album.release_date || ""),
          )
          .map(
            (album) =>
              `${normalizeMusicName(album.title)}:${album.release_date}`,
          )
          .filter((key) => releaseKeys.has(key)),
      );
      return matchingReleases.size >= 2 ? candidate : null;
    }),
  );
  const verified = matches.filter(Boolean);
  if (verified.length) return verified.length === 1 ? verified[0] : null;

  const tracks = await lookupItunes(artistId, "song", { limit: 200, signal });
  const trackKey = (title, artist) =>
    `${normalizeMusicName(parseTrackCredits(title).title)}:${normalizeMusicName(splitArtistCredits(artist)[0])}`;
  const trackKeys = new Set(
    tracks
      .filter((track) => track.wrapperType === "track" && track.trackName && track.artistName)
      .map((track) => trackKey(track.trackName, track.artistName)),
  );
  if (trackKeys.size < 2) return null;
  const trackMatches = await Promise.all(candidates.map(async (candidate) => {
    if (!candidate.id) return null;
    const topTracks = await getDeezerArtistTopTracks(candidate.id);
    const matchingTracks = new Set((topTracks.data || [])
      .filter((track) => track.title && track.artist?.name)
      .map((track) => trackKey(track.title, track.artist.name))
      .filter((key) => trackKeys.has(key)));
    return matchingTracks.size >= 2 ? candidate : null;
  }));
  const verifiedTracks = trackMatches.filter(Boolean);
  return verifiedTracks.length === 1 ? verifiedTracks[0] : null;
}

export async function fetchDeezerArtistImage(
  artistName,
  artistId = null,
  requireVerifiedIdentity = false,
  { signal } = {},
) {
  if (signal?.aborted) throw new DOMException("Request cancelled.", "AbortError");
  if (!artistName) return "";

  const cacheKey = `${artistName.trim().toLowerCase()}::${artistId || ""}::${requireVerifiedIdentity}`;
  const loadImage = () => searchDeezerArtists(artistName)
      .then(async (searchResults) => {
        if (signal?.aborted) throw new DOMException("Request cancelled.", "AbortError");
        const candidates = getDeezerArtistCandidates(searchResults, artistName);
        const artist = candidates.length === 1 && !requireVerifiedIdentity
          ? candidates[0]
          : await findDeezerArtistByReleases(candidates, artistId, signal);
        const imageUrls = [
          artist?.picture_xl,
          artist?.picture_big,
          artist?.picture_medium,
        ];
        return (
          imageUrls.find(
            (imageUrl) =>
              imageUrl &&
              !/\/images\/artist\/\//i.test(imageUrl) &&
              !/2a96cbd8b46e442fc41c2b86b821562f/i.test(imageUrl),
          ) || ""
        );
      });
  if (signal && !deezerArtistImageCache.has(cacheKey)) {
    const image = await loadImage();
    if (signal.aborted) throw new DOMException("Request cancelled.", "AbortError");
    if (!deezerArtistImageCache.has(cacheKey)) {
      deezerArtistImageCache.set(cacheKey, Promise.resolve(image));
    }
    return image;
  }
  if (!deezerArtistImageCache.has(cacheKey)) {
    const request = loadImage()
      .catch((error) => {
        deezerArtistImageCache.delete(cacheKey);
        throw error;
      });
    deezerArtistImageCache.set(cacheKey, request);
  }

  const image = await deezerArtistImageCache.get(cacheKey);
  if (signal?.aborted) throw new DOMException("Request cancelled.", "AbortError");
  return image;
}

export async function fetchDeezerRelatedArtists(artistName) {
  const cacheKey = artistName.trim().toLowerCase();
  if (!deezerRelatedArtistCache.has(cacheKey)) {
    const request = (async () => {
      const searchResults = await searchDeezerArtists(artistName);
      const candidates = getDeezerArtistCandidates(searchResults, artistName);
      const artist = candidates.length === 1 ? candidates[0] : null;
      if (!artist?.id) return [];

      const relatedResults = await queueDeezerJsonp(
        `/artist/${encodeURIComponent(artist.id)}/related?limit=30`,
      );
      return (relatedResults.data || [])
        .filter((candidate) => candidate.name && candidate.id)
        .map((candidate, rank) => ({
          id: String(candidate.id),
          name: candidate.name,
          rank,
        }));
    })().catch((error) => {
      deezerRelatedArtistCache.delete(cacheKey);
      throw error;
    });
    deezerRelatedArtistCache.set(cacheKey, request);
  }

  return deezerRelatedArtistCache.get(cacheKey);
}

// MusicBrainz release tags and recording credits use exact identity checks.
export async function fetchMusicBrainzAlbumTags(albumName, artistName) {
  if (!albumName || !artistName) return [];

  const cacheKey = `${normalizeMusicName(albumName)}::${normalizeMusicName(artistName)}`;
  if (!musicBrainzAlbumTagCache.has(cacheKey)) {
    const request = (async () => {
      const escapeSearchValue = (value) => value.replace(/["\\]/g, "\\$&");
      const params = new URLSearchParams({
        query: `releasegroup:"${escapeSearchValue(albumName)}" AND artist:"${escapeSearchValue(artistName)}"`,
        fmt: "json",
        limit: "10",
      });
      const data = await fetchMusicBrainzJson(
        `https://musicbrainz.org/ws/2/release-group/?${params.toString()}`,
        "album tag search",
      );

      const releaseGroup = (data["release-groups"] || []).find(
        (candidate) =>
          normalizeMusicName(candidate.title) ===
            normalizeMusicName(albumName) &&
          candidate["artist-credit"]?.some(
            (credit) =>
              normalizeMusicName(credit.name || credit.artist?.name) ===
              normalizeMusicName(artistName),
          ),
      );
      return releaseGroup?.tags || [];
    })().catch((error) => {
      musicBrainzAlbumTagCache.delete(cacheKey);
      throw error;
    });
    musicBrainzAlbumTagCache.set(cacheKey, request);
  }

  return musicBrainzAlbumTagCache.get(cacheKey);
}

export async function fetchMusicBrainzRecordingCredits(
  trackName,
  artistName,
  albumName = "",
  country = "",
) {
  if (!trackName || !artistName) {
    return {
      writers: [],
      composers: [],
      lyricists: [],
      producers: [],
      labels: [],
      creditsSourceUrl: "",
    };
  }

  const cacheKey = [
    normalizeMusicName(trackName),
    normalizeMusicName(artistName),
    normalizeMusicName(albumName),
    String(country).toUpperCase(),
  ].join("::");
  if (!musicBrainzSongCreditCache.has(cacheKey)) {
    const request = (async () => {
      const escapeSearchValue = (value) => value.replace(/["\\]/g, "\\$&");
      const baseTrackName = trackName
        .replace(
          /\s*(?:\([^)]*(?:version|edit|remix|live|acoustic|instrumental|radio|remaster|feat|ft\.?|with)[^)]*\)|\[[^\]]*(?:version|edit|remix|live|acoustic|instrumental|radio|remaster|feat|ft\.?|with)[^\]]*\])\s*$/i,
          "",
        )
        .trim();
      const searchTitles = [...new Set([trackName, baseTrackName])].filter(
        Boolean,
      );
      const normalizedSearchTitles = new Set(
        searchTitles.map(normalizeMusicName),
      );
      let matchingRecordings = [];
      for (const searchTitle of searchTitles) {
        const query = [
          `recording:"${escapeSearchValue(searchTitle)}"`,
          `artist:"${escapeSearchValue(artistName)}"`,
          albumName ? `release:"${escapeSearchValue(albumName)}"` : "",
        ]
          .filter(Boolean)
          .join(" AND ");
        const params = new URLSearchParams({
          query,
          fmt: "json",
          limit: "10",
        });
        const searchResults = await fetchMusicBrainzJson(
          `https://musicbrainz.org/ws/2/recording/?${params.toString()}`,
          "song credit search",
        );
        matchingRecordings = (searchResults.recordings || []).filter(
          (recording) => {
            if (
              !normalizedSearchTitles.has(normalizeMusicName(recording.title))
            ) {
              return false;
            }

            return matchesMusicBrainzArtistCredit(
              recording["artist-credit"] || [],
              artistName,
            );
          },
        );
        if (matchingRecordings.length) break;
      }

      const normalizedAlbumName = normalizeMusicName(albumName);
      matchingRecordings.sort((left, right) => {
        const getScore = (recording) => {
          const matchesAlbum =
            normalizedAlbumName &&
            (recording.releases || []).some(
              (release) =>
                normalizeMusicName(release.title) === normalizedAlbumName,
            );
          const isAlternate =
            /\b(?:live|karaoke|cover|instrumental)\b/i.test(
              recording.disambiguation || "",
            );
          return Number(Boolean(matchesAlbum)) * 2 - Number(isAlternate);
        };
        return getScore(right) - getScore(left);
      });

      const match = matchingRecordings[0];
      if (!match?.id) {
        return {
          writers: [],
          composers: [],
          lyricists: [],
          producers: [],
          labels: [],
          creditsSourceUrl: "",
        };
      }

      const recordingParams = new URLSearchParams({
        inc: "artist-rels+work-rels+releases+artist-credits",
        fmt: "json",
      });
      const recording = await fetchMusicBrainzJson(
        `https://musicbrainz.org/ws/2/recording/${encodeURIComponent(match.id)}?${recordingParams.toString()}`,
        "song credit details",
      );
      const credits = {
        writers: new Set(),
        composers: new Set(),
        lyricists: new Set(),
        producers: new Set(),
      };
      const addRelations = (relations = []) => {
        relations.forEach((relation) => {
          const type = String(relation.type || "").toLowerCase();
          const name =
            relation.artist?.name ||
            relation.label?.name ||
            relation.recording?.title;
          if (!name) return;

          if (/\b(?:songwriter|writer)\b/.test(type)) {
            credits.writers.add(name);
          }
          if (/\bcomposer\b/.test(type)) {
            credits.composers.add(name);
          }
          if (/\blyricist\b/.test(type)) {
            credits.lyricists.add(name);
          }
          if (/\bproducer\b/.test(type)) {
            credits.producers.add(name);
          }
        });
      };
      addRelations(recording.relations);

      const workId = recording.relations?.find((relation) => relation.work?.id)?.work.id;
      if (workId) {
        const workParams = new URLSearchParams({
          inc: "artist-rels",
          fmt: "json",
        });
        const work = await fetchMusicBrainzJson(
          `https://musicbrainz.org/ws/2/work/${encodeURIComponent(workId)}?${workParams.toString()}`,
          "song work credits",
        );
        addRelations(work.relations);
      }

      const releases = [...(recording.releases || [])].sort((left, right) => {
        const getScore = (release) =>
          Number(
            Boolean(
              normalizedAlbumName &&
                normalizeMusicName(release.title) === normalizedAlbumName,
            ),
          ) *
            2 +
          Number(Boolean(country && release.country === country));
        return getScore(right) - getScore(left);
      });
      const releaseId = releases[0]?.id;
      let labels = [];
      if (releaseId) {
        const releaseParams = new URLSearchParams({
          inc: "labels",
          fmt: "json",
        });
        const release = await fetchMusicBrainzJson(
          `https://musicbrainz.org/ws/2/release/${encodeURIComponent(releaseId)}?${releaseParams.toString()}`,
          "song label lookup",
        );
        labels = (release["label-info"] || [])
          .map((labelInfo) => labelInfo.label?.name)
          .filter(Boolean);
      }

      return {
        writers: [...credits.writers],
        composers: [...credits.composers],
        lyricists: [...credits.lyricists],
        producers: [...credits.producers],
        labels: [...new Set(labels)],
        creditsSourceUrl: `https://musicbrainz.org/recording/${match.id}`,
      };
    })().catch((error) => {
      musicBrainzSongCreditCache.delete(cacheKey);
      throw error;
    });
    musicBrainzSongCreditCache.set(cacheKey, request);
  }

  return musicBrainzSongCreditCache.get(cacheKey);
}
