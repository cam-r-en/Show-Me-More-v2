import {
  FALLBACK_ARTIST_IMAGE,
  resolveArtistImage,
  getCustomImage,
  getSpotifyAccessToken,
  resolveWikidataArtistIdentity,
  formatGenreName,
  formatArtistDisplayName,
} from "../homeAPI.js";
import {
  fetchDeezerRelatedArtists,
  fetchMusicBrainzAlbumTags,
  fetchSpotifyAlbumTracks,
  fetchWikipediaArtistSummary,
  lookupItunes,
  searchItunes as searchItunesPage,
} from "../fullCard/mediaAPI.js";
import {
  getHighResolutionArtworkUrl,
  isNonStandardAlbumTitle,
  parseTrackCredits,
  splitArtistCredits,
} from "../fullCard/utility.js";

const genreSearchCache = new Map();
const canonicalArtistRecordCache = new Map();
const artistReleaseEligibilityCache = new Map();
const artistAlbumCatalogCache = new Map();
const MAX_GENRE_SONGS_PER_ARTIST = 3;
const MAX_GENRE_SONGS_PER_ALBUM = 2;

export async function getAccessToken() {
  return await getSpotifyAccessToken();
}

function normalizeKey(str) {
  return (str || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

// Normalize names for matching, but split collaboration names before calling this.
function normalizeArtistName(name) {
  return normalizeKey(name);
}

function splitCollaborationName(name) {
  return name
    .split("&")
    .map((part) => normalizeArtistName(part.trim()))
    .filter(Boolean);
}

// Gather standalone names from this page, earlier cards, and optional search inputs.
function collectKnownSoloNames(
  rawArtists,
  previouslyShownArtists = [],
  sourceArtists = [],
) {
  const knownSoloNames = new Set();
  const allArtists = [
    ...rawArtists,
    ...previouslyShownArtists,
    ...sourceArtists,
  ];

  for (const artist of allArtists) {
    const name =
      typeof artist === "string"
        ? artist
        : artist?.name || artist?.artistName || artist?.title;

    if (!name) continue;

    const parts = splitCollaborationName(name);
    if (parts.length === 1) {
      knownSoloNames.add(parts[0]);
    }
  }

  return knownSoloNames;
}

// Drop a collaboration only when one of its normalized artist parts is known solo.
function filterCollaborations(rawArtists, knownSoloNames) {
  return rawArtists.filter((artist) => {
    const parts = splitCollaborationName(artist.name || artist.artistName || "");
    const isCollaboration = parts.length > 1;
    const matchesKnownSolo = parts.some((part) => knownSoloNames.has(part));

    return !(isCollaboration && matchesKnownSolo);
  });
}

// Prefer Deezer artist artwork while using Wikipedia for bios and image fallbacks.
async function formatMusicArtist(
  item,
  tag = null,
  spotifyToken = null,
  { loadBio = true, loadImage = true } = {},
) {
  const artistName = item.artistName || item.name;
  const displayName = item.spotifyArtistId
    ? artistName
    : formatArtistDisplayName(artistName);
  const wikiDetails =
    loadBio || loadImage
      ? await withTimeout(
          fetchWikipediaArtistSummary(displayName),
          {},
          1500,
        )
      : {};
  const customImage = getCustomImage(displayName, "music");
  const providerImage =
    loadImage && !customImage
      ? await withTimeout(
          resolveArtistImage(displayName, spotifyToken, {
            skipWikipedia: true,
            spotifyImageFallback: item.spotifyImageUrl || "",
          }),
          FALLBACK_ARTIST_IMAGE,
          8000,
        )
      : FALLBACK_ARTIST_IMAGE;
  const itemTags = tag || item.primaryGenreName
    ? [tag || item.primaryGenreName]
    : [];
  const resolvedProviderImage =
    providerImage !== FALLBACK_ARTIST_IMAGE ? providerImage : "";
  const imageUrl =
    customImage ||
    resolvedProviderImage ||
    wikiDetails.imageUrl ||
    item.imageUrl ||
    item.image;

  return {
    id: String(item.artistId || item.id || artistName),
    artistId: item.artistId,
    itunesArtistName: artistName,
    spotifyArtistId: item.spotifyArtistId || "",
    wikidataArtistId: item.wikidataArtistId || "",
    name: displayName,
    title: displayName,
    type: "artist",
    genres: itemTags,
    tags: itemTags,
    subtitle: itemTags[0] || "",
    imageUrl: imageUrl || FALLBACK_ARTIST_IMAGE,
    image: imageUrl || FALLBACK_ARTIST_IMAGE,
    images: [{ url: imageUrl || FALLBACK_ARTIST_IMAGE }],
    icons: [{ url: imageUrl || FALLBACK_ARTIST_IMAGE }],
    primaryGenreName: item.primaryGenreName || itemTags[0] || "",
    externalUrl: item.artistLinkUrl || item.externalUrl || item.url || "",
    bio: loadBio ? wikiDetails.bio || "" : "",
    bioSourceUrl: loadBio ? wikiDetails.bioSourceUrl || "" : "",
  };
}

// Format Apple Music album records while preserving fields used by cards and filters.
function formatItunesAlbum(item, genre = null) {
  const artistName =
    item.artistName || item.artist || item.subtitle || "Unknown Artist";
  const title = item.collectionName || item.name || item.title;
  const artwork =
    getHighResolutionArtworkUrl(item.artworkUrl100) ||
    item.imageUrl ||
    item.image ||
    "";
  const itemTags = item.primaryGenreName
    ? [item.primaryGenreName]
    : genre
      ? [genre]
      : [];
  return {
    id: String(item.collectionId || item.id || `${title}-${artistName}`),
    collectionId: item.collectionId || item.id,
    artistId: item.artistId,
    title,
    name: title,
    type: "album",
    artist: artistName,
    genres: itemTags,
    tags: itemTags,
    subtitle: artistName,
    trackCount: Number(item.trackCount) || null,
    itemCount: item.trackCount ? `${item.trackCount} tracks` : null,
    releaseDate: item.releaseDate?.slice(0, 10) || null,
    imageUrl: artwork,
    image: artwork,
    images: [{ url: artwork }],
    externalUrl: item.collectionViewUrl || item.externalUrl || item.url || "",
  };
}

function formatItunesSong(item, genre = null) {
  const artistName = item.artistName || item.artist || "Unknown Artist";
  const title = item.trackName || item.name || item.title;
  const artwork =
    getHighResolutionArtworkUrl(item.artworkUrl100) ||
    item.imageUrl ||
    item.image ||
    "";
  const itemTags = item.primaryGenreName
    ? [item.primaryGenreName]
    : genre
      ? [genre]
      : [];
  return {
    id: String(item.trackId || `${title}-${artistName}`),
    trackId: item.trackId,
    collectionId: item.collectionId || null,
    collectionName: item.collectionName || "",
    collectionArtistName: item.collectionArtistName || "",
    collectionType: item.collectionType || "",
    albumType: item.albumType || "",
    trackCount: Number(item.trackCount) || null,
    title,
    name: title,
    type: "song",
    artist: artistName,
    artistName,
    genres: itemTags,
    tags: itemTags,
    subtitle: artistName,
    releaseDate: item.releaseDate?.slice(0, 10) || null,
    durationMs: Number(item.trackTimeMillis) || null,
    previewUrl: item.previewUrl || "",
    imageUrl: artwork,
    image: artwork,
    images: [{ url: artwork }],
    collectionViewUrl: item.collectionViewUrl || "",
    externalUrl: item.trackViewUrl || item.externalUrl || item.url || "",
  };
}

function asResultList(value) {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

// Optional image enrichment should not block autocomplete when a provider is slow.
function withTimeout(promise, fallback, timeoutMs) {
  return new Promise((resolve) => {
    const timeoutId = setTimeout(() => resolve(fallback), timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timeoutId);
        resolve(value || fallback);
      },
      () => {
        clearTimeout(timeoutId);
        resolve(fallback);
      },
    );
  });
}

// Normalize names for matching so capitalization and punctuation do not matter.
function normalizeSuggestionText(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

// Split a query into words, which lets album titles and artist names match separately.
function getSuggestionTokens(value) {
  return String(value || "")
    .toLowerCase()
    .match(/[a-z0-9]+/g) || [];
}

// Count title and artist word matches separately; artist matches get more weight
// so an album by the requested artist outranks a title that only mentions them.
function getAlbumSuggestionScore(item, queryTokens) {
  const titleTokens = getSuggestionTokens(item.collectionName);
  const artistTokens = getSuggestionTokens(item.artistName);
  let titleMatches = 0;
  let artistMatches = 0;

  for (const queryToken of queryTokens) {
    if (titleTokens.some((token) => token.startsWith(queryToken))) {
      titleMatches += 1;
    } else if (artistTokens.some((token) => token.startsWith(queryToken))) {
      artistMatches += 1;
    }
  }

  return {
    titleMatches,
    artistMatches,
    score: titleMatches * 2 + artistMatches * 3,
  };
}

function isSingleAlbumRelease(item) {
  return (
    item.albumType?.toLowerCase() === "single" ||
    /\s[-–—]\s*(?:single|ep)$/i.test(item.collectionName || "")
  );
}

// Keep autocomplete callers working with a simple candidate array.
async function searchItunes(entity, term, options = {}) {
  const { items } = await searchItunesPage(entity, term, {
    limit: options.limit ?? (entity === "album" ? 100 : 50),
  });
  return items;
}

// Search Spotify when iTunes has no matching album, then adapt its fields to the
// same shape as iTunes so the existing matching and suggestion rendering can be reused.
async function searchSpotifyAlbums(term, token) {
  const response = await fetch(
    `https://api.spotify.com/v1/search?q=${encodeURIComponent(
      term,
    )}&type=album&limit=50`,
    {
      headers: { Authorization: `Bearer ${token}` },
    },
  );
  if (!response.ok) {
    throw new Error(
      `Spotify album search error: ${response.status} ${response.statusText}`,
    );
  }
  const data = await response.json();
  return asResultList(data.albums?.items).map((album) => ({
    collectionId: album.id,
    spotifyAlbumId: album.id,
    collectionName: album.name,
    albumType: album.album_type,
    artistName: album.artists.map((artist) => artist.name).join(", "),
    trackCount: Number(album.total_tracks) || null,
    releaseDate: album.release_date || null,
    artworkUrl100: album.images?.[0]?.url || "",
    collectionViewUrl: album.external_urls?.spotify || "",
  }));
}

async function searchAlbumCatalogByArtist(query, matchesQuery) {
  const explicitArtist = query.match(/^(.+?)\s+by\s+(.+)$/i)?.[2];
  const words = query
    .trim()
    .split(/\s+/)
    .filter((word) => normalizeSuggestionText(word) !== "by");
  const artistTerms = explicitArtist
    ? [explicitArtist.trim()]
    : [2, 3, 1]
        .map((wordCount) => words.slice(-wordCount).join(" "))
        .filter(Boolean);

  for (const artistTerm of [...new Set(artistTerms)]) {
    const artists = await searchItunes("musicArtist", artistTerm, {
      limit: 10,
    });
    const artist = artists.find(
      (candidate) =>
        normalizeSuggestionText(candidate.artistName) ===
        normalizeSuggestionText(artistTerm),
    );
    if (!artist?.artistId) continue;

    const albums = await lookupItunes(artist.artistId, "album", {
      limit: 200,
    });
    const matches = albums.filter(
      (album) => album.collectionName && matchesQuery(album),
    );
    if (matches.length > 0) return matches;
  }

  return [];
}

// Fetch and rank the album or artist suggestions shown beneath the search field.
export async function fetchMusicSuggestions(type, query) {
  const isAlbum = type === "album";
  if (!isAlbum && type !== "artist") {
    throw new Error(`Unsupported music suggestion type: ${type}`);
  }

  const entity = isAlbum ? "album" : "musicArtist";
  const normalizedQuery = normalizeSuggestionText(query);
  const queryTokens = getSuggestionTokens(query).filter(
    (token) => token !== "by",
  );
  if (isAlbum && queryTokens.length === 0) return [];

  let matches;
  if (isAlbum) {
    // Only show albums where every query word appears in the title or artist.
    const matchesQuery = (item) => {
      if (isSingleAlbumRelease(item)) return false;
      const { titleMatches, artistMatches } = getAlbumSuggestionScore(
        item,
        queryTokens,
      );
      return titleMatches + artistMatches === queryTokens.length;
    };

    // If the full title-and-artist phrase fails, try shorter phrases from either
    // end of the query; the original query is still used to validate each result.
    const searchWords = query
      .trim()
      .split(/\s+/)
      .filter(
        (word) =>
          normalizeSuggestionText(word) &&
          normalizeSuggestionText(word) !== "by",
      );
    const searchTerms = [];
    const maxTrimmedWords = Math.min(3, searchWords.length - 1);
    for (let trimCount = 1; trimCount <= maxTrimmedWords; trimCount += 1) {
      searchTerms.push(
        searchWords.slice(0, -trimCount).join(" "),
        searchWords.slice(trimCount).join(" "),
      );
    }

    const uniqueSearchTerms = [...new Set(searchTerms)];
    // iTunes is the primary source; try Spotify only when it has no valid matches.
    const searchErrors = [];
    let itunesFailed = false;
    const searchApple = async (term, limit = 100) => {
      try {
        return (await searchItunes(entity, term, { limit })).filter(
          matchesQuery,
        );
      } catch (error) {
        itunesFailed = true;
        searchErrors.push(error);
        return [];
      }
    };

    matches = await searchApple(query);

    if (matches.length === 0) {
      const spotifyToken = await withTimeout(
        getSpotifyAccessToken(),
        null,
        1500,
      );
      if (spotifyToken) {
        try {
          matches = (await searchSpotifyAlbums(query, spotifyToken)).filter(
            matchesQuery,
          );
        } catch (error) {
          searchErrors.push(error);
        }
      }
    }

    // If neither provider matched the full query, retry iTunes with the shorter terms.
    if (matches.length === 0 && !itunesFailed) {
      for (const [index, term] of uniqueSearchTerms.entries()) {
        matches = await searchApple(term);
        if (
          matches.length > 0 ||
          itunesFailed ||
          index === uniqueSearchTerms.length - 1
        ) {
          break;
        }
      }
    }

    // Search the artist's catalog directly when broad text searches miss a
    // known album, especially for explicit "album by artist" queries.
    if (matches.length === 0 && !itunesFailed) {
      try {
        matches = await searchAlbumCatalogByArtist(query, matchesQuery);
      } catch (error) {
        searchErrors.push(error);
      }
    }

    if (matches.length === 0 && searchErrors.length > 0) {
      throw searchErrors[0];
    }
  } else {
    matches = (await searchItunes(entity, query)).filter((item) =>
      normalizeSuggestionText(item.artistName).includes(normalizedQuery),
    );
  }

  if (isAlbum) {
    matches.sort((left, right) => {
      const leftScore = getAlbumSuggestionScore(left, queryTokens);
      const rightScore = getAlbumSuggestionScore(right, queryTokens);
      return rightScore.score - leftScore.score;
    });
  } else {
    const uniqueArtists = new Map();
    matches.forEach((item) => {
      const nameKey = normalizeSuggestionText(item.artistName);
      if (!uniqueArtists.has(nameKey)) uniqueArtists.set(nameKey, item);
    });
    matches.splice(0, matches.length, ...uniqueArtists.values());
  }

  if (!isAlbum) {
    const artistMatches = matches.slice(0, 8);
    const [spotifyToken, wikiImageResults] = await Promise.all([
      withTimeout(getSpotifyAccessToken(), null, 1500),
      Promise.allSettled(
        artistMatches.map((item) =>
          withTimeout(
            fetchWikipediaArtistSummary(
              formatArtistDisplayName(item.artistName),
            ),
            {},
            1800,
          ),
        ),
      ),
    ]);
    const wikiImages = wikiImageResults.map((result, index) => {
      if (result.status === "fulfilled") return result.value;
      console.warn(
        `Could not load the Wikipedia image for ${artistMatches[index].artistName}:`,
        result.reason,
      );
      return {};
    });

    return Promise.all(
      artistMatches.map(async (item, index) => {
        const wikiImage = wikiImages[index].imageUrl || "";
        const providerImage = await withTimeout(
          resolveArtistImage(item.artistName, spotifyToken, {
            skipWikipedia: true,
          }),
          FALLBACK_ARTIST_IMAGE,
          8000,
        );
        const imageUrl =
          providerImage !== FALLBACK_ARTIST_IMAGE
            ? providerImage
            : wikiImage || FALLBACK_ARTIST_IMAGE;

        return {
          id: String(item.artistId),
          name: item.artistName,
          title: item.artistName,
          type: "artist",
          subtitle: item.primaryGenreName || "Artist",
          primaryGenreName: item.primaryGenreName,
          artistId: item.artistId,
          imageUrl,
          externalUrl: item.artistLinkUrl,
        };
      }),
    );
  }

  return matches.slice(0, 8).map((item) => ({
    id: String(item.collectionId),
    name: item.collectionName,
    title: item.collectionName,
    type: "album",
    artist: item.artistName,
    subtitle: item.artistName,
    collectionId: item.collectionId,
    spotifyAlbumId: item.spotifyAlbumId || "",
    primaryGenreName: item.primaryGenreName,
    trackCount: item.trackCount,
    releaseDate: item.releaseDate?.slice(0, 10) || null,
    imageUrl: getHighResolutionArtworkUrl(item.artworkUrl100),
    externalUrl: item.collectionViewUrl,
  }));
}

function parseTrackRange(rangeStr) {
  if (!rangeStr || rangeStr === "Doesn't Matter") return null;
  const match = rangeStr.match(/(\d+)-(\d+)/);
  return match
    ? { min: Number.parseInt(match[1], 10), max: Number.parseInt(match[2], 10) }
    : null;
}

function getAlbumKey(name, artist) {
  return `${normalizeKey(name)}::${normalizeKey(artist)}`;
}

// Translate detailed album tags into the broader genres used by the catalog candidates.
const albumTagGenreWeights = {
  "alternative r&b": { "r&b/soul": 2, alternative: 1 },
  "art pop": { pop: 2, alternative: 1 },
  "baroque pop": { pop: 2, alternative: 1 },
  "chamber folk": { folk: 2, alternative: 1 },
  "chamber pop": { pop: 2, alternative: 1 },
  electronic: { electronic: 2 },
  "emo rap": { "hip-hop/rap": 2 },
  "experimental hip hop": { "hip-hop/rap": 2, alternative: 1 },
  folk: { folk: 1 },
  "glitch hop": { electronic: 1, "hip-hop/rap": 2 },
  "glitch pop": { electronic: 1, pop: 1 },
  "hip hop": { "hip-hop/rap": 1 },
  "indie pop": { pop: 1, alternative: 1 },
  "neo-psychedelia": { alternative: 2, rock: 1 },
  "r&b": { "r&b/soul": 1 },
  rap: { "hip-hop/rap": 1 },
  "synth pop": { electronic: 1, pop: 1 },
  folktronica: { electronic: 1, folk: 1, alternative: 1 },
};

function getAlbumStyleWeights(tags) {
  const weights = new Map();
  for (const tag of tags) {
    const tagWeights = albumTagGenreWeights[tag.name?.toLowerCase()];
    if (!tagWeights) continue;
    const tagCount = Math.max(1, Math.min(Number(tag.count) || 1, 3));
    for (const [genre, weight] of Object.entries(tagWeights)) {
      const key = normalizeKey(genre);
      weights.set(key, (weights.get(key) || 0) + tagCount * weight);
    }
  }
  return weights;
}

function getAlbumStyleScore(album, styleWeights) {
  const key = normalizeKey(album.primaryGenreName);
  return styleWeights.get(key) || 0;
}

function matchesGenre(item, genreName) {
  const itemGenre = normalizeKey(item.primaryGenreName || "");
  const requestedGenre = normalizeKey(genreName);
  return (
    itemGenre &&
    requestedGenre &&
    (itemGenre === requestedGenre ||
      itemGenre.startsWith(requestedGenre) ||
      requestedGenre.startsWith(itemGenre))
  );
}

async function getGenreCandidates(entity, genreName) {
  const cacheKey = `${entity}:${normalizeKey(genreName)}`;
  if (!genreSearchCache.has(cacheKey)) {
    const request = searchItunesPage(entity, genreName, {
      limit: 200,
      offset: 0,
    }).catch((error) => {
      genreSearchCache.delete(cacheKey);
      throw error;
    });
    genreSearchCache.set(cacheKey, request);
  }
  const { items } = await genreSearchCache.get(cacheKey);
  return items.filter((item) => matchesGenre(item, genreName));
}

async function hasOriginalArtistRelease(artist) {
  const artistId = String(artist.artistId || "");
  const artistName = artist.artistName || artist.name || "";
  if (!artistId || !artistName) return false;

  if (!artistReleaseEligibilityCache.has(artistId)) {
    const request = lookupItunes(artistId, "album", { limit: 200 })
      .then((albums) =>
        albums.some((album) => {
          const title = album.collectionName || "";
          const albumArtists = splitArtistCredits(album.artistName);
        // Apple returns producer credits too; count only artist-led releases.
          const isArtistLead =
            String(album.artistId || "") === artistId &&
            albumArtists.some(
              (name) => normalizeKey(name) === normalizeKey(artistName),
            );
          const isMultiTrackProject =
            Number(album.trackCount) >= 4 &&
            !/\s[-–—]\s*single$/i.test(title) &&
            !/\b(?:live|greatest hits|best of|compilation|anthology|collection|remix)\b/i.test(
              title,
            );

          return (
            album.wrapperType === "collection" &&
            isArtistLead &&
            isMultiTrackProject
          );
        }),
      )
      .catch((error) => {
        artistReleaseEligibilityCache.delete(artistId);
        console.warn(
          `Could not verify original releases for ${artistName}:`,
          error,
        );
        return true;
      });
    artistReleaseEligibilityCache.set(artistId, request);
  }

  return artistReleaseEligibilityCache.get(artistId);
}

function hasEligibleTrackCount(item, lengthsFilter) {
  if (isSingleAlbumRelease(item) || Number(item.trackCount) <= 1) return false;
  const constraint = parseTrackRange(lengthsFilter?.[0]);
  if (!constraint) return true;
  const trackCount = Number(item.trackCount);
  return (
    trackCount >= constraint.min &&
    trackCount <= constraint.max
  );
}

async function fetchArtistGenrePage(
  genreName,
  spotifyToken,
  offset = 0,
  limit = 30,
  previouslyShownArtists = [],
  excludedArtistName = "",
  includeImages = true,
) {
  // iTunes ignores offset for some searches, so cache its largest page and slice locally.
  const genreItems = await getGenreCandidates("musicArtist", genreName);
  const rawItems = genreItems.slice(offset, offset + limit);
  const knownSoloNames = collectKnownSoloNames(
    genreItems,
    previouslyShownArtists,
    [excludedArtistName],
  );
  const filteredItems = filterCollaborations(
    rawItems.map((item) => ({ ...item, name: item.artistName })),
    knownSoloNames,
  );
  const canonicalItems = [];
  for (let index = 0; index < filteredItems.length; index += 5) {
    const batch = await Promise.all(
      filteredItems.slice(index, index + 5).map(async (item) => {
        const wikidataArtist = await resolveWikidataArtistIdentity(
          item.artistName,
        );
        const canonicalName =
          wikidataArtist?.name || formatArtistDisplayName(item.artistName);
        let canonicalRecord = null;
        const canonicalKey = normalizeKey(canonicalName);
        if (canonicalKey !== normalizeKey(item.artistName)) {
          if (!canonicalArtistRecordCache.has(canonicalKey)) {
            const request = findExactArtistRecord(canonicalName).catch(
              (error) => {
                canonicalArtistRecordCache.delete(canonicalKey);
                console.warn(
                  `Could not resolve the canonical iTunes artist record for ${canonicalName}:`,
                  error,
                );
                return null;
              },
            );
            canonicalArtistRecordCache.set(canonicalKey, request);
          }
          canonicalRecord =
            await canonicalArtistRecordCache.get(canonicalKey);
        }

        return {
          ...item,
          ...(canonicalRecord || {}),
          artistName: canonicalName,
          wikidataArtistId: wikidataArtist?.id || "",
        };
      }),
    );
    canonicalItems.push(...batch);
  }
  const seenArtists = new Set();
  previouslyShownArtists.forEach((artist) => {
    const name = normalizeKey(
      formatArtistDisplayName(artist.name || artist.title),
    );
    if (name) seenArtists.add(name);
    if (artist.spotifyArtistId) {
      seenArtists.add(`spotify:${artist.spotifyArtistId}`);
    }
    if (artist.wikidataArtistId) {
      seenArtists.add(`wikidata:${artist.wikidataArtistId}`);
    }
    if (artist.artistId) seenArtists.add(`itunes:${artist.artistId}`);
  });
  const excludedName = normalizeKey(formatArtistDisplayName(excludedArtistName));
  const uniqueItems = canonicalItems.filter((item) => {
    const key = normalizeKey(item.artistName);
    const artistId = String(item.artistId || "");
    const spotifyArtistId = String(item.spotifyArtistId || "");
    const wikidataArtistId = String(item.wikidataArtistId || "");
    if (
      !key ||
      key === excludedName ||
      seenArtists.has(key) ||
      (artistId && seenArtists.has(`itunes:${artistId}`)) ||
      (spotifyArtistId && seenArtists.has(`spotify:${spotifyArtistId}`)) ||
      (wikidataArtistId && seenArtists.has(`wikidata:${wikidataArtistId}`))
    ) {
      return false;
    }
    seenArtists.add(key);
    if (artistId) seenArtists.add(`itunes:${artistId}`);
    if (spotifyArtistId) {
      seenArtists.add(`spotify:${spotifyArtistId}`);
    }
    if (wikidataArtistId) {
      seenArtists.add(`wikidata:${wikidataArtistId}`);
    }
    return true;
  });
  const catalogEligibleItems = [];
  for (let index = 0; index < uniqueItems.length; index += 5) {
    const batch = uniqueItems.slice(index, index + 5);
    const eligibility = await Promise.all(
      batch.map((item) => hasOriginalArtistRelease(item)),
    );
    batch.forEach((item, batchIndex) => {
      if (eligibility[batchIndex]) catalogEligibleItems.push(item);
    });
  }
  const formattedItems = await Promise.all(
    catalogEligibleItems.map((item) =>
      formatMusicArtist(item, genreName, spotifyToken, {
        loadBio: false,
        loadImage: includeImages,
      }),
    ),
  );

  return {
    items: formattedItems,
    rawCount: rawItems.length,
    hasMore: offset + rawItems.length < genreItems.length,
  };
}

async function fetchAlbumGenrePage(
  genreName,
  lengthsFilter,
  offset = 0,
  limit = 30,
  previouslyShownAlbums = [],
  excludedAlbumKey = "",
) {
  const genreItems = await getGenreCandidates("album", genreName);
  const rawItems = genreItems.slice(offset, offset + limit);
  const seenAlbums = new Set(
    previouslyShownAlbums.map((album) =>
      getAlbumKey(album.name || album.title, album.artist || album.subtitle),
    ),
  );
  if (excludedAlbumKey) seenAlbums.add(excludedAlbumKey);
  const uniqueItems = rawItems.filter((item) => {
    const key = getAlbumKey(item.collectionName, item.artistName);
    if (seenAlbums.has(key)) return false;
    seenAlbums.add(key);
    return true;
  });
  const eligibleItems = uniqueItems.filter((item) =>
    hasEligibleTrackCount(item, lengthsFilter),
  );

  return {
    items: eligibleItems.map((item) => formatItunesAlbum(item, genreName)),
    rawCount: rawItems.length,
    hasMore: offset + rawItems.length < genreItems.length,
  };
}

async function fetchSongGenrePage(
  genreName,
  offset = 0,
  limit = 30,
  excludedTrackIds = [],
) {
  const genreItems = await getGenreCandidates("song", genreName);
  const seenSongs = new Set();
  const excludedIds = new Set(excludedTrackIds.map(String));
  const artistCounts = new Map();
  const albumCounts = new Map();
  const diversifiedSongs = [];

  for (const song of genreItems) {
    if (song.wrapperType !== "track" || !song.trackName) continue;
    if (song.trackId && excludedIds.has(String(song.trackId))) continue;
    const songKey = song.trackId
      ? `id:${song.trackId}`
      : `name:${normalizeKey(song.trackName)}:${normalizeKey(song.artistName)}:${normalizeKey(song.collectionName)}`;
    if (seenSongs.has(songKey)) continue;
    seenSongs.add(songKey);

    const leadArtist =
      splitArtistCredits(song.artistName)[0] || song.artistName;
    const artistKey = normalizeKey(leadArtist);
    const albumKey = song.collectionName
      ? getAlbumKey(song.collectionName, leadArtist)
      : song.collectionId
        ? `id:${song.collectionId}`
        : "";
    if (
      (artistKey &&
        (artistCounts.get(artistKey) || 0) >= MAX_GENRE_SONGS_PER_ARTIST) ||
      (albumKey &&
        (albumCounts.get(albumKey) || 0) >= MAX_GENRE_SONGS_PER_ALBUM)
    ) {
      continue;
    }

    diversifiedSongs.push(song);
    if (artistKey) {
      artistCounts.set(artistKey, (artistCounts.get(artistKey) || 0) + 1);
    }
    if (albumKey) {
      albumCounts.set(albumKey, (albumCounts.get(albumKey) || 0) + 1);
    }
  }

  const pageSongs = diversifiedSongs.slice(offset, offset + limit);

  return {
    items: pageSongs.map((song) => formatItunesSong(song, genreName)),
    rawCount: pageSongs.length,
    hasMore: offset + pageSongs.length < diversifiedSongs.length,
  };
}

async function fetchArtistGenreGroups(genres, spotifyToken) {
  return Promise.all(
    genres.map(async (genreName) => {
      const page = await fetchArtistGenrePage(
        genreName,
        spotifyToken,
        0,
        30,
        [],
        "",
        true,
      );
      return {
        subgenreName: formatGenreName(genreName),
        recommendationLabel: "Artists in this genre",
        items: page.items,
        rawCount: page.rawCount,
        hasMore: page.hasMore,
        pagination: {
          entity: "musicArtist",
          term: genreName,
          includeImages: true,
        },
      };
    }),
  );
}

async function fetchMusicGenreGroups(genres, spotifyToken) {
  const groups = await Promise.all(
    genres.map(async (genreName) => {
      const [artistPage, albumPage, songPage] = await Promise.all([
        fetchArtistGenrePage(genreName, spotifyToken, 0, 30, [], "", true),
        fetchAlbumGenrePage(genreName, null),
        fetchSongGenrePage(genreName),
      ]);
      const formattedGenre = formatGenreName(genreName);
      return [
        {
          subgenreName: `${formattedGenre}-artists`,
          heading: `${formattedGenre} — Artists`,
          recommendationLabel: "Artists in this genre",
          items: artistPage.items,
          rawCount: artistPage.rawCount,
          hasMore: artistPage.hasMore,
          pagination: {
            entity: "musicArtist",
            term: genreName,
            includeImages: true,
          },
        },
        {
          subgenreName: `${formattedGenre}-albums`,
          heading: `${formattedGenre} — Albums`,
          recommendationLabel: "Albums in this genre",
          items: albumPage.items,
          rawCount: albumPage.rawCount,
          hasMore: albumPage.hasMore,
          pagination: { entity: "album", term: genreName },
        },
        {
          subgenreName: `${formattedGenre}-songs`,
          heading: `${formattedGenre} — Songs`,
          recommendationLabel: "Songs in this genre",
          items: songPage.items,
          rawCount: songPage.rawCount,
          hasMore: songPage.hasMore,
          pagination: { entity: "song", term: genreName },
        },
      ];
    }),
  );
  return groups.flat();
}

async function fetchAlbumGenreGroups(genres, lengthsFilter) {
  return Promise.all(
    genres.map(async (genreName) => {
      const page = await fetchAlbumGenrePage(genreName, lengthsFilter);
      return {
        subgenreName: formatGenreName(genreName),
        recommendationLabel: "Albums in this genre",
        items: page.items,
        rawCount: page.rawCount,
        hasMore: page.hasMore,
        pagination: { entity: "album", term: genreName, lengthsFilter },
      };
    }),
  );
}

export async function fetchMoreAlbumResults(
  pagination,
  offset = 30,
  limit = 30,
  previouslyShownAlbums = [],
) {
  if (pagination?.entity !== "album" || !pagination.term) {
    throw new Error("Album pagination details are missing or invalid.");
  }
  return fetchAlbumGenrePage(
    pagination.term,
    pagination.lengthsFilter,
    offset,
    limit,
    previouslyShownAlbums,
    pagination.excludedAlbumKey,
  );
}

export async function fetchMoreGenreResults(
  pagination,
  offset = 30,
  limit = 30,
  previouslyShownItems = [],
) {
  if (pagination?.entity === "creditArtist") {
    if (!Array.isArray(pagination.candidates)) {
      throw new Error("Artist credit pagination details are missing or invalid.");
    }
    const spotifyToken = pagination.includeImages
      ? await withTimeout(getSpotifyAccessToken(), null, 1500)
      : null;
    return formatCreditArtistPage(
      pagination.candidates,
      spotifyToken,
      offset,
      limit,
    );
  }
  if (pagination?.entity === "creditAlbum") {
    if (!Array.isArray(pagination.items)) {
      throw new Error("Album credit pagination details are missing or invalid.");
    }
    const items = pagination.items.slice(offset, offset + limit);
    return {
      items,
      rawCount: items.length,
      hasMore: offset + items.length < pagination.items.length,
    };
  }
  if (!pagination?.entity || !pagination.term) {
    throw new Error("Music pagination details are missing or invalid.");
  }
  if (pagination.entity === "album") {
    return fetchMoreAlbumResults(
      pagination,
      offset,
      limit,
      previouslyShownItems,
    );
  }
  if (pagination.entity === "song") {
    return fetchSongGenrePage(
      pagination.term,
      offset,
      limit,
      pagination.excludedTrackIds || [],
    );
  }
  if (pagination.entity !== "musicArtist") {
    throw new Error(`Unsupported music pagination entity: ${pagination.entity}`);
  }

  const spotifyToken = pagination.includeImages
    ? await withTimeout(getSpotifyAccessToken(), null, 1500)
    : null;
  return fetchArtistGenrePage(
    pagination.term,
    spotifyToken,
    offset,
    limit,
    previouslyShownItems,
    pagination.excludedArtistName,
    pagination.includeImages,
  );
}

async function findArtistRecord(selection) {
  const name = (selection.name || selection.title || "").trim();
  if (!name) return null;
  if (selection.artistId || selection.primaryGenreName || selection.genres?.length) {
    return {
      artistId: selection.artistId || selection.id,
      artistName: name,
      primaryGenreName:
        selection.primaryGenreName || selection.genres?.[0] || selection.tags?.[0],
      artistLinkUrl: selection.externalUrl,
    };
  }

  const candidates = await searchItunes("musicArtist", name);
  return (
    candidates.find(
      (candidate) => normalizeKey(candidate.artistName) === normalizeKey(name),
    ) || candidates[0] || { artistName: name }
  );
}

async function findAlbumRecord(selection) {
  const name = (selection.name || selection.title || "").trim();
  const artist = selection.artist || selection.subtitle || "";
  if (!name) return null;

  const selectedRecord =
    selection.collectionId || selection.spotifyAlbumId || selection.primaryGenreName
      ? {
          collectionId: selection.collectionId || null,
          spotifyAlbumId: selection.spotifyAlbumId || "",
          collectionName: name,
          artistName: artist,
          primaryGenreName: selection.primaryGenreName,
          trackCount: selection.trackCount,
          releaseDate: selection.releaseDate,
          artworkUrl100: selection.imageUrl || selection.image,
          collectionViewUrl: selection.externalUrl,
        }
      : null;
  if (selection.collectionId || selection.spotifyAlbumId) {
    return selectedRecord;
  }

  const candidates = await searchItunesPage(
    "album",
    `${name} ${artist}`.trim(),
    { limit: 50 },
  );
  const exactMatch = candidates.items.find(
    (candidate) =>
      normalizeKey(candidate.collectionName) === normalizeKey(name) &&
      (!artist ||
        normalizeKey(candidate.artistName) === normalizeKey(artist)),
  );
  if (exactMatch) return exactMatch;

  if (selection.collectionId) {
    const selectedMatch = candidates.items.find(
      (candidate) => String(candidate.collectionId) === String(selection.collectionId),
    );
    if (selectedMatch) return selectedMatch;
  }

  return (
    candidates.items.find(
      (candidate) => normalizeKey(candidate.collectionName) === normalizeKey(name),
    ) || selectedRecord
  );
}

function matchesSongArtist(trackArtist, selectedArtist) {
  if (normalizeKey(trackArtist) === normalizeKey(selectedArtist)) return true;
  const selectedArtists = new Set(
    splitArtistCredits(selectedArtist).map(normalizeKey),
  );
  return splitArtistCredits(trackArtist).some((artist) =>
    selectedArtists.has(normalizeKey(artist)),
  );
}

async function findSongRecord(selection) {
  const name = (selection.name || selection.title || "").trim();
  const artist = (
    selection.artist ||
    selection.artistName ||
    selection.subtitle ||
    ""
  ).trim();
  if (!name || !artist) return null;

  const trackId =
    selection.trackId ||
    (/^\d+$/.test(String(selection.id || "")) ? selection.id : null);
  if (trackId) {
    const tracks = await lookupItunes(trackId, "song", { limit: 1 });
    const exactTrack = tracks.find(
      (track) =>
        track.wrapperType === "track" &&
        normalizeKey(track.trackName) === normalizeKey(name) &&
        matchesSongArtist(track.artistName, artist),
    );
    if (exactTrack) return exactTrack;
  }

  const candidates = await searchItunesPage(
    "song",
    `${name} ${artist}`,
    { limit: 50 },
  );
  return (
    candidates.items.find(
      (track) =>
        track.wrapperType === "track" &&
        normalizeKey(track.trackName) === normalizeKey(name) &&
        matchesSongArtist(track.artistName, artist),
    ) || null
  );
}

async function resolveAlbumGenre(album) {
  if (album.primaryGenreName) return album.primaryGenreName;
  const artistName = album.artistName || album.artist;
  if (!artistName) return "";
  const artist = await findArtistRecord({ name: artistName });
  return artist?.primaryGenreName || "";
}

async function fetchSimilarSongGroups(selections) {
  return Promise.all(
    selections.map(async (selection) => {
      const track = await findSongRecord(selection);
      const selectedGenres = Array.isArray(selection.genres)
        ? selection.genres
        : selection.tags || [];
      const genreName =
        track?.primaryGenreName ||
        selection.primaryGenreName ||
        (typeof selectedGenres[0] === "string"
          ? selectedGenres[0]
          : selectedGenres[0]?.name) ||
        "";
      const sourceItem = formatItunesSong(track || selection, genreName);
      const trackId = track?.trackId || selection.trackId || "";
      const excludedTrackIds = trackId ? [String(trackId)] : [];
      const page = genreName
        ? await fetchSongGenrePage(genreName, 0, 30, excludedTrackIds)
        : { items: [], rawCount: 0, hasMore: false };

      return {
        subgenreName: `Similar to ${sourceItem.name}`,
        heading: `Similar to ${sourceItem.name}`,
        recommendationLabel: genreName
          ? `Other ${genreName} songs`
          : "Similar songs",
        sourceItem,
        items: page.items,
        rawCount: page.rawCount,
        hasMore: page.hasMore,
        pagination: genreName
          ? { entity: "song", term: genreName, excludedTrackIds }
          : null,
      };
    }),
  );
}

// Collect the featured names while preserving a selected artist whose own name
// contains separators such as the ampersand in "Earth, Wind & Fire".
function getTrackCredits(track, sourceArtistName = "") {
  const parsedCredits = parseTrackCredits(track.trackName || track.name);
  const artistName = track.artistName || "";
  const artistCredits =
    normalizeKey(artistName) === normalizeKey(sourceArtistName)
      ? [artistName]
      : splitArtistCredits(artistName);
  return [
    ...new Set([
      ...artistCredits,
      ...parsedCredits.featuredArtists,
    ]),
  ];
}

function hasCredit(credits, artistName) {
  const normalizedName = normalizeKey(artistName);
  return normalizedName
    ? credits.some((credit) => normalizeKey(credit) === normalizedName)
    : false;
}

async function findExactArtistRecord(name) {
  const candidates = await searchItunes("musicArtist", name);
  return (
    candidates.find(
      (candidate) => normalizeKey(candidate.artistName) === normalizeKey(name),
    ) || null
  );
}

async function getArtistAlbumCatalog(artistName) {
  const cacheKey = normalizeKey(artistName);
  if (!artistAlbumCatalogCache.has(cacheKey)) {
    const request = (async () => {
      const artist = await findExactArtistRecord(artistName);
      return artist?.artistId
        ? lookupItunes(artist.artistId, "album", { limit: 200 })
        : [];
    })().catch((error) => {
      artistAlbumCatalogCache.delete(cacheKey);
      throw error;
    });
    artistAlbumCatalogCache.set(cacheKey, request);
  }
  return artistAlbumCatalogCache.get(cacheKey);
}

// Apple artist lookups include tracks where the artist appears as a guest.
async function getArtistTrackCredits(artist) {
  if (!artist?.artistId) return [];
  const tracks = await lookupItunes(artist.artistId, "song", { limit: 200 });
  return tracks.filter((track) => track.trackName);
}

async function formatCreditArtistPage(
  candidates,
  spotifyToken,
  offset = 0,
  limit = 30,
) {
  const pageCandidates = candidates.slice(offset, offset + limit);
  const items = await Promise.all(
    pageCandidates.map((candidate) =>
      formatMusicArtist(
        { artistName: candidate.name },
        null,
        spotifyToken,
        { loadBio: false, loadImage: true },
      ),
    ),
  );

  return {
    items,
    rawCount: pageCandidates.length,
    hasMore: offset + pageCandidates.length < candidates.length,
  };
}

// Rank direct collaborators first, then artists who share credits with those collaborators.
async function fetchSimilarArtistsByCredits(artist) {
  const artistName = artist.artistName;
  const seedCredits = await getArtistTrackCredits(artist);
  const directCollaborators = new Map();

  for (const track of seedCredits) {
    const credits = getTrackCredits(track, artistName);
    if (!hasCredit(credits, artistName)) continue;

    for (const credit of credits) {
      const key = normalizeKey(credit);
      if (!key || key === normalizeKey(artistName)) continue;
      const collaborator = directCollaborators.get(key) || {
        name: credit,
        appearances: 0,
      };
      collaborator.appearances += 1;
      directCollaborators.set(key, collaborator);
    }
  }

  const rankedArtists = new Map();
  for (const collaborator of directCollaborators.values()) {
    rankedArtists.set(normalizeKey(collaborator.name), {
      ...collaborator,
      score: collaborator.appearances * 3,
      direct: true,
    });
  }

  const topCollaborators = [...directCollaborators.values()]
    .sort((left, right) => right.appearances - left.appearances)
    .slice(0, 8);

  const collaboratorCatalogs = await Promise.all(
    topCollaborators.map(async (collaborator) => {
      const collaboratorRecord = await findExactArtistRecord(collaborator.name);
      if (!collaboratorRecord?.artistId) return [];
      return getArtistTrackCredits(collaboratorRecord);
    }),
  );

  collaboratorCatalogs.forEach((tracks, index) => {
    const collaborator = topCollaborators[index];
    for (const track of tracks) {
      const credits = getTrackCredits(track, collaborator.name);
      if (!hasCredit(credits, collaborator.name)) continue;

      for (const credit of credits) {
        const key = normalizeKey(credit);
        if (
          !key ||
          key === normalizeKey(artistName) ||
          key === normalizeKey(collaborator.name)
        ) {
          continue;
        }
        const candidate = rankedArtists.get(key) || {
          name: credit,
          appearances: 0,
          score: 0,
          direct: false,
        };
        candidate.score += Math.max(1, collaborator.appearances);
        rankedArtists.set(key, candidate);
      }
    }
  });

  const candidates = [...rankedArtists.values()]
    .filter((candidate) => normalizeKey(candidate.name) !== normalizeKey(artistName))
    .sort(
      (left, right) =>
        right.score - left.score ||
        Number(right.direct) - Number(left.direct) ||
        left.name.localeCompare(right.name),
    );

  return candidates;
}

// Find full albums by Deezer-related artists, not by the source album's features.
async function fetchSimilarAlbums(album, lengthsFilter) {
  const albumName = album.collectionName;
  const artistName = album.artistName || "";
  const sourceAlbumKey = getAlbumKey(albumName, artistName);
  let seedTracks = [];
  if (album.spotifyAlbumId) {
    if (!album.spotifyToken) {
      throw new Error("Spotify access token is required for this album's track credits.");
    }
    seedTracks = (await fetchSpotifyAlbumTracks(
      album.spotifyAlbumId,
      album.spotifyToken,
    )).map((track) => ({
      trackId: `${track.name}::${track.artists.join(",")}`,
      trackName: track.name,
      artistName: track.artists.join(", "),
      collectionId: album.collectionId,
      collectionName: albumName,
      trackCount: album.trackCount,
      releaseDate: album.releaseDate,
      collectionViewUrl: album.collectionViewUrl,
    }));
  } else if (album.collectionId) {
    seedTracks = await lookupItunes(album.collectionId, "song", { limit: 200 });
  }
  const sourceCredits = new Set();
  splitArtistCredits(artistName).forEach((credit) =>
    sourceCredits.add(normalizeKey(credit)),
  );
  for (const track of seedTracks) {
    for (const credit of getTrackCredits(track, artistName)) {
      sourceCredits.add(normalizeKey(credit));
    }
  }

  const sourceLeadNames = splitArtistCredits(artistName);
  let tagLookupError = null;
  const [albumTags, relatedArtistGroups] = await Promise.all([
    fetchMusicBrainzAlbumTags(albumName, artistName).catch((error) => {
      tagLookupError = error;
      if (error?.name === "MusicBrainzRequestError" && error.retryable) {
        console.warn(
          `MusicBrainz is temporarily unavailable; using related-artist ranking for "${albumName}" by ${artistName}.`,
        );
      } else {
        console.warn(
          `Could not load style tags for "${albumName}" by ${artistName}; using related-artist ranking.`,
          error,
        );
      }
      return [];
    }),
    Promise.all(
      sourceLeadNames.map((name) => fetchDeezerRelatedArtists(name)),
    ),
  ]);
  const styleWeights = getAlbumStyleWeights(albumTags);
  if (!styleWeights.size && !tagLookupError) {
    console.warn(
      `No usable album-specific style tags found for "${albumName}" by ${artistName}; using related-artist ranking.`,
    );
  }
  const relatedArtists = new Map();
  relatedArtistGroups.flat().forEach((candidate) => {
    const key = normalizeKey(candidate.name);
    if (!key || sourceCredits.has(key)) return;
    const current = relatedArtists.get(key);
    if (!current || candidate.rank < current.rank) {
      relatedArtists.set(key, candidate);
    }
  });

  const prioritizedArtists = [...relatedArtists.values()]
    .sort((left, right) => left.rank - right.rank)
    .slice(0, 20);
  const rankedAlbums = new Map();
  for (let index = 0; index < prioritizedArtists.length; index += 5) {
    const batch = await Promise.all(
      prioritizedArtists.slice(index, index + 5).map(async (relatedArtist) => {
        const albums = await getArtistAlbumCatalog(relatedArtist.name);
        return albums
          .filter((candidate) => {
            const albumArtists = splitArtistCredits(candidate.artistName);
            return (
              candidate.wrapperType === "collection" &&
              candidate.collectionName &&
              albumArtists.some(
                (name) =>
                  normalizeKey(name) === normalizeKey(relatedArtist.name),
              ) &&
              !albumArtists.some((name) =>
                sourceCredits.has(normalizeKey(name)),
              ) &&
              !isNonStandardAlbumTitle(candidate.collectionName) &&
              hasEligibleTrackCount(candidate, lengthsFilter) &&
              getAlbumKey(candidate.collectionName, candidate.artistName) !==
                sourceAlbumKey
            );
          })
          .map((item, albumIndex) => ({
            item,
            relatedRank: relatedArtist.rank,
            albumIndex,
            styleScore: getAlbumStyleScore(item, styleWeights),
          }))
          .sort(
            (left, right) =>
              right.styleScore - left.styleScore ||
              left.albumIndex - right.albumIndex,
          )
          .slice(0, 3);
      }),
    );

    batch.flat().forEach(({ item, relatedRank, albumIndex, styleScore }) => {
      const key = getAlbumKey(item.collectionName, item.artistName);
      const current = rankedAlbums.get(key);
      // Prioritize album-style matches enough to distinguish albums by the same artist.
      const score = styleScore * 100 - relatedRank;
      if (!current || score > current.score) {
        rankedAlbums.set(key, { item, relatedRank, albumIndex, score });
      }
    });
  }

  return [...rankedAlbums.values()]
    .sort(
      (left, right) =>
        right.score - left.score ||
        left.relatedRank - right.relatedRank ||
        left.albumIndex - right.albumIndex,
    )
    .map(({ item }) => formatItunesAlbum(item));
}

async function fetchSameTitleAlbums(album) {
  const albumName = album.collectionName || "";
  if (!albumName) return [];

  const artistNames = new Set(
    splitArtistCredits(album.artistName || "").map(normalizeKey),
  );
  const { items } = await searchItunesPage("album", albumName, { limit: 50 });
  const sameTitleAlbums = new Map();

  items
    .filter(
      (candidate) =>
        candidate.wrapperType === "collection" &&
        normalizeKey(candidate.collectionName) === normalizeKey(albumName) &&
        Number(candidate.trackCount) > 1 &&
        candidate.collectionId,
    )
    .filter(
      (candidate) =>
        String(candidate.collectionId) !== String(album.collectionId || ""),
    )
    .filter((candidate) => {
      const candidateArtists = splitArtistCredits(candidate.artistName || "");
      return (
        candidateArtists.length > 0 &&
        !candidateArtists.some((artist) => artistNames.has(normalizeKey(artist)))
      );
    })
    .forEach((candidate) => {
      sameTitleAlbums.set(String(candidate.collectionId), candidate);
    });

  return [...sameTitleAlbums.values()]
    .slice(0, 8)
    .map((candidate) => formatItunesAlbum(candidate));
}

export async function fetchMusicResults(formData) {
  const subcategory = (formData.subcategory || "").toLowerCase();
  const subfield = formData.subfield;
  const needsSpotifyToken =
    (subcategory.includes("artist") &&
      ["Similar Artists", "Something New"].includes(subfield)) ||
    (subcategory.includes("album") && subfield === "Similar Albums");
  const spotifyToken = needsSpotifyToken
    ? await withTimeout(getSpotifyAccessToken(), null, 1500)
    : null;

  if (subcategory.includes("genre")) {
    if (!formData.none?.length) return [];
    return fetchMusicGenreGroups(formData.none, spotifyToken);
  }

  if (subcategory.includes("song") && subfield === "Similar Songs") {
    const selections = (Array.isArray(formData.query)
      ? formData.query
      : [formData.query]
    )
      .filter(Boolean)
      .map((selection) =>
        typeof selection === "string" ? { name: selection.trim() } : selection,
      )
      .filter((selection) => selection.name || selection.title)
      .slice(0, 5);
    return fetchSimilarSongGroups(selections);
  }

  if (subcategory.includes("artist")) {
    if (subfield === "Similar Artists") {
      const selections = (Array.isArray(formData.query)
        ? formData.query
        : [formData.query]
      )
        .filter(Boolean)
        .map((selection) =>
          typeof selection === "string" ? { name: selection.trim() } : selection,
        )
        .filter((selection) => selection.name || selection.title)
        .slice(0, 5);

      return Promise.all(
        selections.map(async (selection) => {
          const artist = await findArtistRecord(selection);
          if (!artist) return null;
          const name = artist.artistName || selection.name || selection.title;
          const genreName =
            artist.primaryGenreName ||
            selection.primaryGenreName ||
            selection.genres?.[0] ||
            "";
          const sourceItem = await formatMusicArtist(
            artist,
            genreName,
            spotifyToken,
          );
          const candidates = await fetchSimilarArtistsByCredits({
            ...artist,
            artistName: name,
          });
          const page = await formatCreditArtistPage(
            candidates,
            spotifyToken,
          );

          return {
            subgenreName: `Similar To: ${name}`,
            heading: `Similar To: ${name}`,
            recommendationLabel: "Results say...",
            sourceItem,
            items: page.items,
            rawCount: page.rawCount,
            hasMore: page.hasMore,
            pagination: {
              entity: "creditArtist",
              candidates,
              includeImages: true,
            },
          };
        }),
      ).then((groups) => groups.filter(Boolean));
    }

    if (subfield === "Something New") {
      if (!formData.none?.length) return [];
      const genreName = formData.none[0];
      return fetchArtistGenreGroups([genreName], spotifyToken);
    }
  }

  if (subcategory.includes("album")) {
    if (subfield === "Similar Albums") {
      const selections = (Array.isArray(formData.query)
        ? formData.query
        : [formData.query]
      )
        .filter(Boolean)
        .map((selection) =>
          typeof selection === "string" ? { name: selection.trim() } : selection,
        )
        .filter((selection) => selection.name || selection.title)
        .slice(0, 5);

      const albumGroups = await Promise.all(
        selections.map(async (selection) => {
          const album = await findAlbumRecord(selection);
          if (!album) return null;
          const artistName = album.artistName || selection.artist || "";
          const albumName = album.collectionName || selection.name || selection.title;
          const genreName = await resolveAlbumGenre(album);
          const sourceItem = formatItunesAlbum(album, genreName);
          const [allItems, sameTitleItems] = await Promise.all([
            fetchSimilarAlbums(
              {
                ...album,
                collectionName: albumName,
                artistName,
                spotifyToken,
              },
              formData.lengths,
            ),
            fetchSameTitleAlbums({
              ...album,
              collectionName: albumName,
              artistName,
            }),
          ]);
          const items = allItems.slice(0, 30);

          return {
            similarGroup: {
              subgenreName: `Similar to ${albumName}`,
              heading: `Similar to ${albumName}`,
              recommendationLabel: "Results say...",
              sourceItem,
              items,
              rawCount: items.length,
              hasMore: items.length < allItems.length,
              pagination: {
                entity: "creditAlbum",
                items: allItems,
              },
            },
            sameTitleGroup: sameTitleItems.length
              ? {
                  subgenreName: `Same-name albums: ${albumName} (${artistName})`,
                  heading: "Same Name, Different Artist",
                  description: `Other full albums titled "${albumName}" by different artists.`,
                  kind: "same-title",
                  items: sameTitleItems,
                  rawCount: sameTitleItems.length,
                  hasMore: false,
                }
              : null,
          };
        }),
      );

      return [
        ...albumGroups.map((group) => group?.similarGroup).filter(Boolean),
        ...albumGroups.map((group) => group?.sameTitleGroup).filter(Boolean),
      ];
    }

    if (subfield === "Something New") {
      if (!formData.none?.length) return [];
      return fetchAlbumGenreGroups(formData.none, formData.lengths);
    }
  }

  return [];
}

export { fetchMusicResults as fetchResultsByCategory };
