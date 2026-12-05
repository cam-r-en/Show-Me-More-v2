import {
  normalizeMusicName,
  splitArtistCredits,
} from "./utility.js";

const deezerRelatedArtistCache = new Map();
const deezerArtistImageCache = new Map();
const musicBrainzAlbumTagCache = new Map();
const musicBrainzSongCreditCache = new Map();
const musicBrainzLabelCache = new Map();
const deezerRequestQueue = [];
const DEEZER_REQUEST_INTERVAL_MS = 250;
const DEEZER_MAX_CONCURRENT_REQUESTS = 2;
const MUSICBRAINZ_REQUEST_INTERVAL_MS = 1100;
const MUSICBRAINZ_MAX_RETRIES = 2;
let deezerJsonpSequence = 0;
let deezerActiveRequests = 0;
let deezerNextRequestAt = 0;
let deezerQueueTimer = null;
let musicBrainzRequestQueue = Promise.resolve();
let musicBrainzNextRequestAt = 0;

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

function fetchMusicBrainzJson(url, requestLabel) {
  const request = musicBrainzRequestQueue.then(async () => {
    for (let attempt = 0; attempt <= MUSICBRAINZ_MAX_RETRIES; attempt++) {
      const delay = musicBrainzNextRequestAt - Date.now();
      if (delay > 0) {
        await new Promise((resolve) => setTimeout(resolve, delay));
      }

      musicBrainzNextRequestAt = Date.now() + MUSICBRAINZ_REQUEST_INTERVAL_MS;
      let response;
      try {
        response = await fetch(url, {
          headers: { Accept: "application/json" },
        });
      } catch {
        if (attempt === MUSICBRAINZ_MAX_RETRIES) {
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

// Query Apple's public catalog without requiring an API key.
export async function searchItunes(entity, term, options = {}) {
  const params = new URLSearchParams({
    term,
    entity,
    limit: String(options.limit ?? 50),
    offset: String(options.offset ?? 0),
  });
  if (options.attribute) params.set("attribute", options.attribute);

  const response = await fetch(
    `https://itunes.apple.com/search?${params.toString()}`,
  );
  if (!response.ok) {
    throw new Error(`iTunes search failed: ${response.status}`);
  }

  const data = await response.json();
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

  const response = await fetch(
    `https://itunes.apple.com/lookup?${params.toString()}`,
  );
  if (!response.ok) {
    throw new Error(`iTunes lookup failed: ${response.status}`);
  }

  const data = await response.json();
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
    searchLimit = 5,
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
  const response = await fetch(
    `https://en.wikipedia.org/w/api.php?${params.toString()}`,
  );
  if (!response.ok) {
    throw new Error(`Wikipedia search failed: ${response.status}`);
  }

  const data = await response.json();
  const preferred = normalizeMusicName(preferredTitle || searchTerm);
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
        title === preferred ? 2 : title.startsWith(preferred) ? 1 : 0;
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
    const summaryResponse = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`,
    );
    if (summaryResponse.status === 404) continue;
    if (!summaryResponse.ok) {
      throw new Error(`Wikipedia summary failed: ${summaryResponse.status}`);
    }

    const summary = await summaryResponse.json();
    if (summary.type === "standard" && summary.extract) {
      return {
        bio: summary.extract,
        bioSourceUrl: summary.content_urls?.desktop?.page,
        imageUrl: summary.thumbnail?.source || "",
      };
    }
  }
  return {};
}

export async function fetchWikipediaArtistSummary(artistName) {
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
          searchLimit: 20,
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
    const response = await fetch(
      `https://api.spotify.com/v1/search?${params.toString()}`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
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
      artistDetails = await fetch(
        `https://api.spotify.com/v1/artists/${encodeURIComponent(artistId)}`,
        { headers: { Authorization: `Bearer ${token}` } },
      )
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
export async function fetchSpotifyAlbumTracks(albumId, token) {
  const tracks = [];
  let nextUrl = `https://api.spotify.com/v1/albums/${encodeURIComponent(albumId)}/tracks?limit=50`;

  while (nextUrl) {
    const response = await fetch(nextUrl, {
      headers: { Authorization: `Bearer ${token}` },
    });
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
  }));
}

function fetchDeezerJsonp(endpoint, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const callbackName = `__showMeMoreDeezer${Date.now()}${deezerJsonpSequence++}`;
    const script = document.createElement("script");
    const requestUrl = new URL(endpoint, "https://api.deezer.com");
    let settled = false;

    const cleanup = () => {
      clearTimeout(timeoutId);
      delete window[callbackName];
      script.remove();
    };
    const finish = (error, data) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (error) reject(error);
      else resolve(data);
    };
    const timeoutId = setTimeout(
      () => finish(new Error("Deezer API request timed out.")),
      timeoutMs,
    );

    requestUrl.searchParams.set("output", "jsonp");
    requestUrl.searchParams.set("callback", callbackName);
    window[callbackName] = (data) => {
      if (data?.error) {
        const message =
          data.error.message || `error code ${data.error.code || "unknown"}`;
        finish(new Error(`Deezer API request failed: ${message}`));
        return;
      }
      finish(null, data);
    };
    script.onerror = () =>
      finish(new Error("Could not load the Deezer API response."));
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

  const { endpoint, timeoutMs, resolve, reject } = deezerRequestQueue.shift();
  deezerActiveRequests += 1;
  deezerNextRequestAt = Date.now() + DEEZER_REQUEST_INTERVAL_MS;
  fetchDeezerJsonp(endpoint, timeoutMs)
    .then(resolve, reject)
    .finally(() => {
      deezerActiveRequests -= 1;
      processDeezerRequestQueue();
    });
  processDeezerRequestQueue();
}

function queueDeezerJsonp(endpoint, timeoutMs) {
  return new Promise((resolve, reject) => {
    deezerRequestQueue.push({ endpoint, timeoutMs, resolve, reject });
    processDeezerRequestQueue();
  });
}

export async function fetchDeezerArtistImage(artistName) {
  if (!artistName) return "";

  const cacheKey = normalizeMusicName(artistName);
  if (!deezerArtistImageCache.has(cacheKey)) {
    const request = queueDeezerJsonp(
      `/search/artist?q=${encodeURIComponent(artistName)}&limit=10`,
      4000,
    )
      .then((searchResults) => {
        const artist = searchResults.data?.find(
          (candidate) =>
            candidate.name &&
            normalizeMusicName(candidate.name) === cacheKey,
        );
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
      })
      .catch((error) => {
        deezerArtistImageCache.delete(cacheKey);
        throw error;
      });
    deezerArtistImageCache.set(cacheKey, request);
  }

  return deezerArtistImageCache.get(cacheKey);
}

export async function fetchDeezerRelatedArtists(artistName) {
  const cacheKey = normalizeMusicName(artistName);
  if (!deezerRelatedArtistCache.has(cacheKey)) {
    const request = (async () => {
      const searchResults = await queueDeezerJsonp(
        `/search/artist?q=${encodeURIComponent(artistName)}&limit=10`,
      );
      const artist = searchResults.data?.find(
        (candidate) =>
          candidate.name &&
          normalizeMusicName(candidate.name) ===
            normalizeMusicName(artistName),
      );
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

// Search an exact release group so the returned tags describe this album, not just its artist.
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
