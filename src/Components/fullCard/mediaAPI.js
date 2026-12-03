import { normalizeMusicName } from "./utility.js";

const deezerRelatedArtistCache = new Map();
const musicBrainzAlbumTagCache = new Map();
let deezerJsonpSequence = 0;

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
) {
  const params = new URLSearchParams({
    action: "query",
    list: "search",
    srsearch: searchTerm,
    format: "json",
    origin: "*",
    srlimit: "5",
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
  const candidates = (data.query?.search || [])
    .map((result) => {
      const title = normalizeMusicName(result.title);
      const snippet = normalizeMusicName(
        (result.snippet || "").replace(/<[^>]*>/g, " "),
      );
      const titleRelevance =
        title === preferred ? 2 : title.startsWith(preferred) ? 1 : 0;
      const contextRelevance =
        contextWords.length > 0 &&
        contextWords.every((word) => title.includes(word))
          ? 4
          : contextWords.length > 0 &&
              contextWords.every((word) => snippet.includes(word))
            ? 2
            : 0;
      return {
        result,
        titleRelevance,
        relevance: titleRelevance + contextRelevance,
      };
    })
    .filter((candidate) => candidate.titleRelevance > 0)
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

function fetchDeezerJsonp(endpoint) {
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
      () => finish(new Error("Deezer artist similarity request timed out.")),
      10000,
    );

    requestUrl.searchParams.set("output", "jsonp");
    requestUrl.searchParams.set("callback", callbackName);
    window[callbackName] = (data) => {
      if (data?.error) {
        const message =
          data.error.message || `error code ${data.error.code || "unknown"}`;
        finish(
          new Error(`Deezer artist similarity request failed: ${message}`),
        );
        return;
      }
      finish(null, data);
    };
    script.onerror = () =>
      finish(new Error("Could not load Deezer artist similarity results."));
    script.src = requestUrl.toString();
    document.head.appendChild(script);
  });
}

export async function fetchDeezerRelatedArtists(artistName) {
  const cacheKey = normalizeMusicName(artistName);
  if (!deezerRelatedArtistCache.has(cacheKey)) {
    const request = (async () => {
      const searchResults = await fetchDeezerJsonp(
        `/search/artist?q=${encodeURIComponent(artistName)}&limit=10`,
      );
      const artist = searchResults.data?.find(
        (candidate) =>
          candidate.name &&
          normalizeMusicName(candidate.name) ===
            normalizeMusicName(artistName),
      );
      if (!artist?.id) return [];

      const relatedResults = await fetchDeezerJsonp(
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
      const response = await fetch(
        `https://musicbrainz.org/ws/2/release-group/?${params.toString()}`,
        { headers: { Accept: "application/json" } },
      );
      if (!response.ok) {
        throw new Error(
          `MusicBrainz album tag search failed: ${response.status}`,
        );
      }

      const data = await response.json();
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
