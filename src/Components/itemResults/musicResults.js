import {
  FALLBACK_ARTIST_IMAGE,
  resolveArtistImage,
  getSpotifyAccessToken,
  formatGenreName,
  formatArtistDisplayName,
} from "../homeAPI.js";

const LASTFM_API_KEY = import.meta.env.VITE_LASTFM_API_KEY;
const artistSuggestionImageCache = new Map();
// Fallback tag mapping for broad discovery categories ("Something New")
const LASTFM_TAG_SEEDS = {
  hiphop: "hip-hop",
  pop: "pop",
  rock: "rock",
  jazz: "jazz",
  metal: "metal",
  country: "country",
  rnb: "r&b",
  blues: "blues",
};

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
      typeof artist === "string" ? artist : artist?.name || artist?.title;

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
    const parts = splitCollaborationName(artist.name);
    const isCollaboration = parts.length > 1;
    const matchesKnownSolo = parts.some((part) => knownSoloNames.has(part));

    return !(isCollaboration && matchesKnownSolo);
  });
}

/**
 * Formats a raw Last.fm artist object into a standardized structure.
 * Fetches higher quality images from Spotify if Last.fm's image is missing or a placeholder.
 */
async function formatLastFmArtist(item, tag = null, spotifyToken = null) {
  const artistName = item.name;
  const displayName = formatArtistDisplayName(artistName);
  const resolvedImg = await resolveArtistImage(displayName, spotifyToken);

  const images = item.image || [];
  const rawLastFmImg =
    images.find((img) => img.size === "extralarge")?.["#text"] ||
    images.find((img) => img.size === "large")?.["#text"] ||
    images.find((img) => img.size === "medium")?.["#text"] ||
    "";

  const hasLastFmImage =
    rawLastFmImg &&
    rawLastFmImg.trim() !== "" &&
    !rawLastFmImg.includes("2a96cbd8b46e442fc41c2b86b821562f");
  const finalImage =
    displayName !== artistName
      ? resolvedImg
      : hasLastFmImage
        ? rawLastFmImg
        : resolvedImg;

  const listenerCount = item.listeners
    ? Number(item.listeners).toLocaleString()
    : null;

  const itemTags = tag
    ? [formatGenreName(tag)]
    : Array.isArray(item.tags?.tag)
      ? item.tags.tag.map((t) => formatGenreName(t.name))
      : [];

  return {
    id: item.mbid || item.name,
    name: displayName,
    title: displayName,
    type: "artist",
    genres: itemTags,
    tags: itemTags,
    followers: listenerCount ? `${listenerCount} listeners` : null,
    listeners: listenerCount,
    matchScore: item.match ? `${Math.round(item.match * 100)}%` : null,
    subtitle: item.match
      ? `Match: ${Math.round(item.match * 100)}%`
      : listenerCount
        ? `${listenerCount} listeners`
        : "",
    imageUrl: finalImage,
    image: finalImage,
    images: [{ url: finalImage }],
    icons: [{ url: finalImage }],
    externalUrl: item.url,
  };
}

/**
 * Formats a raw Last.fm album object into a standardized structure.
 */
function formatLastFmAlbum(item, tag = null) {
  const images = item.image || [];
  const imageUrl =
    images.find((img) => img.size === "extralarge")?.["#text"] ||
    images.find((img) => img.size === "large")?.["#text"] ||
    images.find((img) => img.size === "medium")?.["#text"] ||
    "";

  const artistName =
    typeof item.artist === "object"
      ? item.artist.name
      : item.artist || "Unknown Artist";

  const itemTags = tag ? [formatGenreName(tag)] : [];

  let trackCount = null;
  if (item.tracks && item.tracks.track) {
    const rawTracks = item.tracks.track;
    trackCount = Array.isArray(rawTracks) ? rawTracks.length : 1;
  }

  return {
    id: item.mbid || `${item.name}-${artistName}`,
    title: item.name,
    name: item.name,
    type: "album",
    artist: artistName,
    genres: itemTags,
    tags: itemTags,
    subtitle: artistName,
    trackCount: trackCount,
    imageUrl: imageUrl || "",
    image: imageUrl || "",
    images: [{ url: imageUrl || "" }],
    externalUrl: item.url,
    popularity: item.playcount ? Number(item.playcount) : null,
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

// Prefer Last.fm's largest real image, skipping its generic placeholder URL.
function getLastFmArtistImage(item) {
  const images = Array.isArray(item?.image) ? item.image : [];
  const imageUrl = ["mega", "extralarge", "large", "medium"]
    .map(
      (size) =>
        images.find((image) => image.size === size)?.["#text"] || "",
    )
    .find(
      (url) =>
        url.trim() !== "" &&
        !url.includes("2a96cbd8b46e442fc41c2b86b821562f"),
    );
  return imageUrl || FALLBACK_ARTIST_IMAGE;
}

// Resolve and cache a Last.fm artist image for iTunes suggestions, which have no artwork.
async function fetchLastFmArtistImage(artistName) {
  const cacheKey = normalizeSuggestionText(artistName);
  if (artistSuggestionImageCache.has(cacheKey)) {
    return artistSuggestionImageCache.get(cacheKey);
  }

  if (!LASTFM_API_KEY) return FALLBACK_ARTIST_IMAGE;

  const response = await fetch(
    `https://ws.audioscrobbler.com/2.0/?method=artist.search&artist=${encodeURIComponent(
      artistName,
    )}&api_key=${LASTFM_API_KEY}&format=json&limit=10`,
  );
  if (!response.ok) {
    throw new Error(`Last.fm API error: ${response.status} ${response.statusText}`);
  }

  const data = await response.json();
  if (Number(data.error) === 6) return FALLBACK_ARTIST_IMAGE;
  if (data.error) {
    throw new Error(`Last.fm API error: ${data.message || data.error}`);
  }
  const artists = asResultList(data.results?.artistmatches?.artist);
  const normalizedName = normalizeSuggestionText(artistName);
  const artist =
    artists.find(
      (candidate) =>
        normalizeSuggestionText(candidate.name) === normalizedName,
    ) || artists[0];
  const imageUrl = getLastFmArtistImage(artist);
  if (imageUrl !== FALLBACK_ARTIST_IMAGE) {
    artistSuggestionImageCache.set(cacheKey, imageUrl);
  }
  return imageUrl;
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

// Spotify groups singles and EPs under the single type; iTunes labels them in the title.
function isSingleAlbumRelease(item) {
  return (
    item.albumType?.toLowerCase() === "single" ||
    /\s[-–—]\s*(?:single|ep)$/i.test(item.collectionName || "")
  );
}

// Search iTunes for album or artist candidates.
async function searchItunes(entity, term) {
  const response = await fetch(
    `https://itunes.apple.com/search?term=${encodeURIComponent(
      term,
    )}&entity=${entity}&limit=50`,
  );
  if (!response.ok) {
    throw new Error(`Music search error: ${response.status} ${response.statusText}`);
  }
  const data = await response.json();
  return asResultList(data.results);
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
    collectionName: album.name,
    albumType: album.album_type,
    artistName: album.artists.map((artist) => artist.name).join(", "),
    artworkUrl100: album.images?.[0]?.url || "",
    collectionViewUrl: album.external_urls?.spotify || "",
  }));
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
    matches = (await searchItunes(entity, query)).filter(matchesQuery);

    if (matches.length === 0) {
      const spotifyToken = await withTimeout(
        getSpotifyAccessToken(),
        null,
        1500,
      );
      if (spotifyToken) {
        matches = (await searchSpotifyAlbums(query, spotifyToken)).filter(
          matchesQuery,
        );
      }
    }

    // If neither provider matched the full query, retry iTunes with the shorter terms.
    if (matches.length === 0) {
      for (const [index, term] of uniqueSearchTerms.entries()) {
        const candidates = await searchItunes(entity, term);
        matches = candidates.filter(matchesQuery);
        if (matches.length > 0 || index === uniqueSearchTerms.length - 1) {
          break;
        }
      }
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
    const [spotifyToken, lastFmImageResults] = await Promise.all([
      withTimeout(getSpotifyAccessToken(), null, 1500),
      Promise.allSettled(
        artistMatches.map((item) =>
          withTimeout(
            fetchLastFmArtistImage(item.artistName),
            FALLBACK_ARTIST_IMAGE,
            1800,
          ),
        ),
      ),
    ]);
    const lastFmImages = lastFmImageResults.map((result, index) => {
      if (result.status === "fulfilled") return result.value;
      console.warn(
        `Could not load the Last.fm image for ${artistMatches[index].artistName}:`,
        result.reason,
      );
      return FALLBACK_ARTIST_IMAGE;
    });

    return Promise.all(
      artistMatches.map(async (item, index) => {
        const lastFmImage = lastFmImages[index];
        const spotifyImage = spotifyToken
          ? await withTimeout(
              resolveArtistImage(item.artistName, spotifyToken),
              lastFmImage,
              1800,
            )
          : lastFmImage;
        const imageUrl =
          spotifyImage === FALLBACK_ARTIST_IMAGE
            ? lastFmImage
            : spotifyImage;

        if (imageUrl !== FALLBACK_ARTIST_IMAGE) {
          artistSuggestionImageCache.set(
            normalizeSuggestionText(item.artistName),
            imageUrl,
          );
        }

        return {
          id: String(item.artistId),
          name: item.artistName,
          title: item.artistName,
          type: "artist",
          subtitle: item.primaryGenreName || "Artist",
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
    imageUrl:
      item.artworkUrl100?.replace(/\/\d+x\d+bb\./, "/600x600bb.") || "",
    externalUrl: item.collectionViewUrl,
  }));
}

/**
 * Helper: Parses track range strings like "5-10 Songs" into { min, max } objects.
 */
function parseTrackRange(rangeStr) {
  if (!rangeStr || rangeStr === "Doesn't Matter") return null;
  const match = rangeStr.match(/(\d+)-(\d+)/);
  if (match) {
    return { min: parseInt(match[1], 10), max: parseInt(match[2], 10) };
  }
  return null;
}
/**
 * Helper: Fetches exact track count for an album via album.getinfo.
 */
async function getEnrichedAlbumTrackCount(artistName, albumName) {
  try {
    const url = `https://ws.audioscrobbler.com/2.0/?method=album.getinfo&artist=${encodeURIComponent(
      artistName,
    )}&album=${encodeURIComponent(albumName)}&api_key=${LASTFM_API_KEY}&format=json`;

    const res = await fetch(url);
    const data = await res.json();
    const album = data.album;

    if (!album || !album.tracks || !album.tracks.track) return null;

    const rawTracks = Array.isArray(album.tracks.track)
      ? album.tracks.track
      : [album.tracks.track];

    return rawTracks.length;
  } catch {
    return null;
  }
}

/**
 * Fetches top artists for Last.fm tags supporting starting page and page count ranges.
 */
async function fetchTagArtists(
  tagsRaw,
  spotifyToken,
  startPage = 1,
  numPages = 1,
  limit = 50,
  previouslyShownArtists = [],
) {
  // Fetch requested pages together, then filter against this batch and earlier pages.
  return await Promise.all(
    tagsRaw.map(async (tagName) => {
      const pageNumbers = Array.from(
        { length: numPages },
        (_, i) => startPage + i,
      );

      const pageResults = await Promise.all(
        pageNumbers.map(async (page) => {
          const url = `https://ws.audioscrobbler.com/2.0/?method=tag.gettopartists&tag=${encodeURIComponent(
            tagName,
          )}&api_key=${LASTFM_API_KEY}&format=json&limit=${limit}&page=${page}`;

          const res = await fetch(url);
          const data = await res.json();
          return data.topartists?.artist || [];
        }),
      );

      const rawItems = pageResults.flat();
      // Include earlier cards so collaborations on later pages can be recognized.
      const knownSoloNames = collectKnownSoloNames(
        rawItems,
        previouslyShownArtists,
      );
      const filteredItems = filterCollaborations(rawItems, knownSoloNames);

      const formattedItems = await Promise.all(
        filteredItems.map((item) =>
          formatLastFmArtist(item, tagName, spotifyToken),
        ),
      );

      return {
        subgenreName: formatGenreName(tagName),
        items: formattedItems,
        // Pagination advances by provider results, even if collaboration filtering removes all of them.
        rawCount: rawItems.length,
      };
    }),
  );
}
/**
 * Fetches top albums for Last.fm tags supporting start page, page count ranges, and track filtering.
 */
async function fetchTagAlbumsWithFilters(
  tagsRaw,
  lengthsFilter,
  startPage = 1,
  numPages = 1,
  limit = 50,
) {
  // Load each requested tag/page pair, then apply track-count limits when requested.
  return await Promise.all(
    tagsRaw.map(async (tagName) => {
      const pageNumbers = Array.from(
        { length: numPages },
        (_, i) => startPage + i,
      );

      const pageResults = await Promise.all(
        pageNumbers.map(async (page) => {
          const url = `https://ws.audioscrobbler.com/2.0/?method=tag.gettopalbums&tag=${encodeURIComponent(
            tagName,
          )}&api_key=${LASTFM_API_KEY}&format=json&limit=${limit}&page=${page}`;

          const res = await fetch(url);
          const data = await res.json();
          return asResultList(data.albums?.album);
        }),
      );

      const rawItems = pageResults.flat();
      let formattedItems = rawItems.map((item) =>
        formatLastFmAlbum(item, tagName),
      );

      formattedItems = await filterAlbumsByTrackCount(
        formattedItems,
        lengthsFilter,
      );

      return {
        subgenreName: formatGenreName(tagName),
        items: formattedItems,
        rawCount: rawItems.length,
        pagination: {
          type: "tag",
          name: tagName,
          lengthsFilter,
        },
      };
    }),
  );
}

async function filterAlbumsByTrackCount(albums, lengthsFilter) {
  const trackConstraint = parseTrackRange(lengthsFilter?.[0]);
  if (!trackConstraint) return albums;

  const checkedAlbums = await Promise.all(
    albums.map(async (album) => {
      const exactCount = await getEnrichedAlbumTrackCount(
        album.subtitle,
        album.name,
      );
      if (exactCount !== null) album.trackCount = exactCount;
      return album;
    }),
  );

  return checkedAlbums.filter((album) => {
    if (!album.trackCount) return true;
    return (
      album.trackCount >= trackConstraint.min &&
      album.trackCount <= trackConstraint.max
    );
  });
}

function getAlbumKey(name, artist) {
  return `${(name || "").trim().toLowerCase()}::${(artist || "")
    .trim()
    .toLowerCase()}`;
}

export async function fetchMoreAlbumResults(
  pagination,
  offset = 30,
  limit = 30,
  previouslyShownAlbums = [],
) {
  if (
    !pagination?.name ||
    (pagination.type !== "tag" && pagination.type !== "artist")
  ) {
    throw new Error("Album pagination details are missing or invalid.");
  }

  const page = Math.floor(offset / limit) + 1;
  const isArtist = pagination.type === "artist";
  const method = isArtist ? "artist.gettopalbums" : "tag.gettopalbums";
  const parameter = isArtist ? "artist" : "tag";
  const response = await fetch(
    `https://ws.audioscrobbler.com/2.0/?method=${method}&${parameter}=${encodeURIComponent(
      pagination.name,
    )}&api_key=${LASTFM_API_KEY}&format=json&limit=${limit}&page=${page}`,
  );
  if (!response.ok) {
    throw new Error(`Last.fm album pagination failed: ${response.status}`);
  }

  const data = await response.json();
  if (data.error) {
    throw new Error(
      data.message || `Last.fm album pagination failed: ${data.error}`,
    );
  }

  const rawItems = asResultList(
    isArtist ? data.topalbums?.album : data.albums?.album,
  );
  const seenAlbums = new Set(
    previouslyShownAlbums.map((album) =>
      getAlbumKey(
        album.name || album.title,
        album.artist || album.subtitle,
      ),
    ),
  );
  const uniqueItems = rawItems.filter((album) => {
    const key = getAlbumKey(
      album.name,
      typeof album.artist === "object" ? album.artist.name : album.artist,
    );
    if (seenAlbums.has(key)) return false;
    seenAlbums.add(key);
    return true;
  });

  const formattedItems = uniqueItems.map((album) =>
    formatLastFmAlbum(album, isArtist ? null : pagination.name),
  );

  return {
    items: await filterAlbumsByTrackCount(
      formattedItems,
      pagination.lengthsFilter,
    ),
    rawCount: rawItems.length,
  };
}

export async function fetchMoreGenreResults(
  genreName,
  searchType = "artist",
  offset = 50,
  limit = 20,
  previouslyShownItems = [],
) {
  const rawGenre = genreName.toLowerCase();
  if (searchType === "album") {
    return fetchMoreAlbumResults(
      { type: "tag", name: rawGenre },
      offset,
      limit,
      previouslyShownItems,
    );
  }

  // Convert the Results page's item offset to a Last.fm page number.
  const page = Math.floor(offset / limit) + 1;
  const spotifyToken = await getSpotifyAccessToken();
  const results = await fetchTagArtists(
    [rawGenre],
    spotifyToken,
    page,
    1,
    limit,
    previouslyShownItems,
  );
  return {
    items: results[0]?.items || [],
    rawCount: results[0]?.rawCount || 0,
  };
}

export async function fetchLastfmResults(formData) {
  const spotifyToken = await getSpotifyAccessToken();
  const subcategory = (formData.subcategory || "").toLowerCase();
  const subfield = formData.subfield;

  // ROUTE 1: Genres (Fetches 2 pages / 100 artists starting from page 1)
  if (subcategory.includes("genre")) {
    if (!formData.none || formData.none.length === 0) return [];
    return await fetchTagArtists(formData.none, spotifyToken, 1, 1, 30);
  }

  // ROUTE 2: Artists
  if (subcategory.includes("artist")) {
    if (subfield === "Similar Artists") {
      const artistSelections = Array.isArray(formData.query)
        ? formData.query
        : [formData.query].filter(Boolean);
      const targetArtists = artistSelections
        .map((selection) =>
          typeof selection === "string"
            ? { name: selection.trim() }
            : selection,
        )
        .filter((selection) => selection.name || selection.title)
        .slice(0, 5);

      if (targetArtists.length === 0) return [];

      const artistGroupPromises = targetArtists.map(async (selection) => {
        const name = (selection.name || selection.title).trim();
        const url = `https://ws.audioscrobbler.com/2.0/?method=artist.getsimilar&artist=${encodeURIComponent(
          name,
        )}&api_key=${LASTFM_API_KEY}&format=json&limit=50`;

        const res = await fetch(url);
        const data = await res.json();
        const similarList = data.similarartists?.artist || [];
        const searchedArtist =
          selection.type === "artist"
            ? selection
            : await formatLastFmArtist(
                { name },
                null,
                spotifyToken,
              );

        // Avoid returning the source artist or collaboration aliases of that artist.
        const nameLower = name.toLowerCase();
        const seenNames = new Set([nameLower]);

        const uniqueItems = [];
        for (const sim of similarList) {
          const simNameLower = sim.name.toLowerCase();
          if (seenNames.has(simNameLower) || simNameLower.includes(nameLower))
            continue;

          seenNames.add(simNameLower);
          uniqueItems.push(sim);
        }

        // Keep the search artist in the known names so matching collaborations are removed.
        const knownSoloNames = collectKnownSoloNames(
          uniqueItems,
          [],
          [name],
        );
        const filteredItems = filterCollaborations(
          uniqueItems,
          knownSoloNames,
        );

        const formattedItems = await Promise.all(
          filteredItems.map((sim) =>
            formatLastFmArtist(sim, null, spotifyToken),
          ),
        );

        return {
          subgenreName: `Similar to: ${name}`,
          // Results renders this separately from the list of recommendations.
          sourceItem: searchedArtist,
          items: formattedItems,
        };
      });

      const resolvedGroups = await Promise.all(artistGroupPromises);
      return resolvedGroups.filter(Boolean);
    }

    if (subfield === "Something New") {
      if (!formData.none || formData.none.length === 0) return [];
      const normalizedKey = normalizeKey(formData.none[0]);
      const tag = LASTFM_TAG_SEEDS[normalizedKey] || formData.none[0];

      return await fetchTagArtists([tag], spotifyToken, 1, 1, 30);
    }
  }

  // ROUTE 3: Albums
  if (subcategory.includes("album")) {
    if (subfield === "Similar Albums") {
      const albumSelections = Array.isArray(formData.query)
        ? formData.query
        : [formData.query].filter(Boolean);
      const targetAlbums = albumSelections
        .map((selection) =>
          typeof selection === "string"
            ? { name: selection.trim() }
            : selection,
        )
        .filter((selection) => selection.name || selection.title)
        .slice(0, 5);

      if (targetAlbums.length === 0) return [];

      const albumGroupPromises = targetAlbums.map(async (selection) => {
        const queryName = (selection.name || selection.title).trim();
        // Preserve a selected provider result; resolve plain text through autocomplete.
        let selectedAlbum =
          selection.type === "album" && selection.artist ? selection : null;
        let matchedAlbum =
          selectedAlbum
            ? {
                name: queryName,
                artist: selectedAlbum.artist,
                mbid: selectedAlbum.mbid,
              }
            : null;

        if (!matchedAlbum) {
          selectedAlbum = (await fetchMusicSuggestions("album", queryName))[0];
          if (selectedAlbum) {
            matchedAlbum = {
              name: selectedAlbum.name,
              artist: selectedAlbum.artist,
              mbid: selectedAlbum.mbid,
            };
          } else {
            const searchUrl = `https://ws.audioscrobbler.com/2.0/?method=album.search&album=${encodeURIComponent(
              queryName,
            )}&api_key=${LASTFM_API_KEY}&format=json&limit=10`;

            const searchRes = await fetch(searchUrl);
            const searchData = await searchRes.json();
            const albumMatches = searchData.results?.albummatches?.album || [];
            const candidates = asResultList(albumMatches);
            const normalizedQuery = queryName.trim().toLowerCase();
            matchedAlbum =
              candidates.find(
                (album) =>
                  album.name?.trim().toLowerCase() === normalizedQuery,
              ) || candidates[0];
          }
        }

        if (!matchedAlbum) return null;

        const artistName =
          typeof matchedAlbum.artist === "object"
            ? matchedAlbum.artist.name
            : matchedAlbum.artist;
        const albumName = matchedAlbum.name;

        const infoUrl = `https://ws.audioscrobbler.com/2.0/?method=album.getinfo&artist=${encodeURIComponent(
          artistName,
        )}&album=${encodeURIComponent(albumName)}&api_key=${LASTFM_API_KEY}&format=json`;

        const infoRes = await fetch(infoUrl);
        const infoData = await infoRes.json();
        const searchedAlbum = infoData.album
          ? formatLastFmAlbum(infoData.album)
          : selectedAlbum || formatLastFmAlbum(matchedAlbum);
        const rawTags = asResultList(infoData.album?.tags?.tag);
        const primaryTag = rawTags[0]?.name || null;
        const pageSize = 30;

        let rawItems = [];
        if (primaryTag) {
          const tagUrl = `https://ws.audioscrobbler.com/2.0/?method=tag.gettopalbums&tag=${encodeURIComponent(
            primaryTag,
          )}&api_key=${LASTFM_API_KEY}&format=json&limit=${pageSize}&page=1`;
          const tagRes = await fetch(tagUrl);
          const tagData = await tagRes.json();
          rawItems = asResultList(tagData.albums?.album);
        } else {
          const artistUrl = `https://ws.audioscrobbler.com/2.0/?method=artist.gettopalbums&artist=${encodeURIComponent(
            artistName,
          )}&api_key=${LASTFM_API_KEY}&format=json&limit=${pageSize}&page=1`;
          const artistRes = await fetch(artistUrl);
          const artistData = await artistRes.json();
          rawItems = asResultList(artistData.topalbums?.album);
        }

        const seenNames = new Set([getAlbumKey(albumName, artistName)]);
        const uniqueItems = rawItems.filter((album) => {
          const artist =
            typeof album.artist === "object"
              ? album.artist.name
              : album.artist;
          const key = getAlbumKey(album.name, artist);
          if (seenNames.has(key)) return false;
          seenNames.add(key);
          return true;
        });

        let formattedItems = uniqueItems.map((sim) =>
          formatLastFmAlbum(sim, primaryTag),
        );

        formattedItems = await filterAlbumsByTrackCount(
          formattedItems,
          formData.lengths,
        );

        return {
          subgenreName: `Similar to: ${albumName} (${artistName})`,
          // Keep the exact searched release visible above its similar albums.
          sourceItem: searchedAlbum,
          items: formattedItems,
          rawCount: rawItems.length,
          pagination: {
            type: primaryTag ? "tag" : "artist",
            name: primaryTag || artistName,
            lengthsFilter: formData.lengths,
          },
        };
      });

      const resolvedGroups = await Promise.all(albumGroupPromises);
      return resolvedGroups.filter(Boolean);
    }

    if (subfield === "Something New") {
      if (!formData.none || formData.none.length === 0) return [];
      // Fetch one page of 30 albums for each selected genre.
      return await fetchTagAlbumsWithFilters(
        formData.none,
        formData.lengths,
        1,
        1,
        30,
      );
    }
  }

  return [];
}

export { fetchLastfmResults as fetchResultsByCategory };
