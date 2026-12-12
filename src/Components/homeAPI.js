import {
  isGameExclusiveToPlatforms,
  PLATFORM_IDS,
} from "./itemResults/games/platformIds.js";
import {
  FALLBACK_GAME_IMAGE,
  hasExplicitAdultContentHints,
  isAdultsOnlyGame,
  igdbFetch,
} from "./itemResults/games/gameResults.js";
import { getGameGenreDescription } from "./itemResults/games/gameGenreDescriptions.js";
import { getConsoleDescription } from "./itemResults/games/consoleDescriptions.js";
import {
  fetchDeezerArtistImage,
  fetchWikipediaArtistSummary,
  lookupItunes,
  searchItunes,
  searchSpotifyItem,
} from "./fullCard/music/mediaAPI.js";
import { cachedPublicResponse } from "./catalogCache.js";
import { fetchAppleCatalog } from "./fullCard/music/appleCatalog.js";

const SPOTIFY_CLIENT_ID = import.meta.env.VITE_SPOTIFY_CLIENT_ID;
const SPOTIFY_CLIENT_SECRET = import.meta.env.VITE_SPOTIFY_CLIENT_SECRET;
const FEATURED_ITEM_COUNT = 8;
const FEATURED_CHART_SIZE = 25;
const RECENT_RELEASE_DAYS = 90;
const FEATURED_GAME_PAGE_SIZE = FEATURED_ITEM_COUNT * 3;
export const HOME_MUSIC_ALBUMS = [
  { artist: "Kendrick Lamar", album: "To Pimp a Butterfly" },
  { artist: "Kanye West", album: "My Beautiful Dark Twisted Fantasy" },
  { artist: "Radiohead", album: "OK Computer" },
  { artist: "Frank Ocean", album: "Blonde" },
  { artist: "Tyler, The Creator", album: "IGOR" },
  { artist: "The Weeknd", album: "After Hours" },
  { artist: "Marvin Gaye", album: "What's Going On" },
  { artist: "Travis Scott", album: "ASTROWORLD" },
  { artist: "Eminem", album: "The Marshall Mathers LP" },
  { artist: "Michael Jackson", album: "Thriller" },
];
const FEATURED_EXCLUSIVE_GAME_PAGE_SIZE = 40;
const FEATURED_EXCLUSIVE_GAME_MAX_PAGES = 4;
const FEATURED_GAME_ESRB_RATINGS = new Set([
  "everyone",
  "everyone-10-plus",
  "teen",
  "mature",
]);
const FEATURED_GAME_DECADE_START_YEAR = 2020;
// Home game data is cached per browser to avoid repeating IGDB requests on refresh.
const HOME_GAME_CACHE_PREFIX = "smm:home-games:igdb:v1:";
const HOME_GAME_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
let homeGameCacheWarningShown = false;

function warnHomeGameCache(error) {
  if (!homeGameCacheWarningShown) {
    console.warn(
      "Home game cache is unavailable; IGDB requests may be repeated:",
      error,
    );
    homeGameCacheWarningShown = true;
  }
}

function readHomeGameCache(key, isValid) {
  try {
    const saved = localStorage.getItem(HOME_GAME_CACHE_PREFIX + key);
    if (!saved) return null;
    const entry = JSON.parse(saved);
    if (
      !entry ||
      typeof entry.savedAt !== "number" ||
      entry.savedAt > Date.now() ||
      Date.now() - entry.savedAt >= HOME_GAME_CACHE_TTL_MS ||
      !isValid(entry.value)
    )
      return null;
    return entry.value;
  } catch (error) {
    warnHomeGameCache(error);
    return null;
  }
}

function writeHomeGameCache(key, value) {
  try {
    localStorage.setItem(
      HOME_GAME_CACHE_PREFIX + key,
      JSON.stringify({ savedAt: Date.now(), value }),
    );
  } catch (error) {
    warnHomeGameCache(error);
  }
}

async function cachedHomeGameContent(key, isValid, load, signal) {
  if (signal?.aborted)
    throw new DOMException("Request cancelled.", "AbortError");
  const cached = readHomeGameCache(key, isValid);
  if (cached !== null) return cached;
  const value = await load();
  if (signal?.aborted)
    throw new DOMException("Request cancelled.", "AbortError");
  if (!isValid(value))
    throw new Error("IGDB returned invalid home game content.");
  writeHomeGameCache(key, value);
  return value;
}

const FEATURED_GAME_CONSOLES = [
  {
    name: "PlayStation",
    platformIds: PLATFORM_IDS.playstation,
    allowedPlatformIds: [...PLATFORM_IDS.playstation, ...PLATFORM_IDS.pc],
  },
  {
    name: "Xbox",
    platformIds: PLATFORM_IDS.xbox,
    allowedPlatformIds: [...PLATFORM_IDS.xbox, ...PLATFORM_IDS.pc],
  },
  {
    name: "Nintendo Switch",
    platformIds: [130],
    allowedPlatformIds: [130, ...PLATFORM_IDS.pc],
  },
];
const publicAssetUrl = (path) =>
  `${import.meta.env.BASE_URL}${path.replace(/^\/+/, "")}`;

// Curated artwork overrides shared by home cards and result cards.
export const customImages = {
  music: {
    Pop: "imgs/Music/Genres - Pop.png",
    Rock: "imgs/Music/Genres - Rock.png",
    "Hip-Hop": "imgs/Music/Genres - Hip-Hop.png",
    "R&B": "imgs/Music/Genres - R&B.png",
    Alternative: "imgs/Music/Genres - Alternative.png",
    Country: "imgs/Music/Genres - Country.png",
    Metal: "imgs/Music/Genres - Metal.png",
    Indie: "imgs/Music/Genres - Indie.png",
    Jazz: "imgs/Music/Genres - Jazz.png",
    Blues: "imgs/Music/Genres - Blues.png",
  },
  game: {
    Action: "imgs/Games/Genres - Action [G].png",
    Adventure: "imgs/Games/Genres - Adventure [G].png",
    Indie: "imgs/Games/Genres - Indie [G].png",
    Platformer: "imgs/Games/Genres - Platformer [G].png",
    Shooter: "imgs/Games/Genres - Shooter [G].png",
    Simulation: "imgs/Games/Genres - Simulation [G].png",
    Fighting: "imgs/Games/Genres - Fighting [G].png",
    Racing: "imgs/Games/Genres - Racing [G].png",
    Casual: "imgs/Games/Genres - Casual [G].png",
    Sports: "imgs/Games/Genres - Sports [G].png",
  },
  "book-standard": {
    Fantasy: "imgs/Books/Standard Books/Genres - Fantasy [SB].png",
    "Science fiction":
      "imgs/Books/Standard Books/Genres - Science Fiction [SB].png",
    Mystery: "imgs/Books/Standard Books/Genres - Mystery [SB].png",
    Romance: "imgs/Books/Standard Books/Genres - Romance [SB].png",
    Horror: "imgs/Books/Standard Books/Genres - Horror [SB].png",
    "Historical fiction":
      "imgs/Books/Standard Books/Genres - Historical Fiction [SB].png",
    Biography: "imgs/Books/Standard Books/Genres - Biography [SB].png",
    Thriller: "imgs/Books/Standard Books/Genres - Thriller [SB].png",
    Adventure: "imgs/Books/Standard Books/Genres - Adventure [SB].png",
    "Literary fiction":
      "imgs/Books/Standard Books/Genres - Literary Fiction [SB].png",
  },
  "book-comics": {
    Superheroes: "imgs/Books/Comics & Graphic Novels/Genres - SH [C&GN].png",
    Fantasy: "imgs/Books/Comics & Graphic Novels/Genres - Fantasy [C&GN].png",
    "Science fiction":
      "imgs/Books/Comics & Graphic Novels/Genres - Science Fiction [C&GN].png",
    Horror: "imgs/Books/Comics & Graphic Novels/Genres - Horror [C&GN].png",
    Adventure:
      "imgs/Books/Comics & Graphic Novels/Genres - Adventure [C&GN].png",
    Mystery: "imgs/Books/Comics & Graphic Novels/Genres - Mystery [C&GN].png",
    Humor: "imgs/Books/Comics & Graphic Novels/Genres - Humor [C&GN].png",
    Memoir: "imgs/Books/Comics & Graphic Novels/Genres - Memoir [C&GN].png",
    Crime: "imgs/Books/Comics & Graphic Novels/Genres - Crime [C&GN].png",
    "Historical fiction":
      "imgs/Books/Comics & Graphic Novels/Genres - Historical History [C&GN].png",
  },
  "book-manga": {
    Action: "imgs/Books/Manga/Genres - Action [M].png",
    Adventure: "imgs/Books/Manga/Genres - Adventure [M].png",
    Fantasy: "imgs/Books/Manga/Genres - Fantasy [M].png",
    Romance: "imgs/Books/Manga/Genres - Romance [M].png",
    Horror: "imgs/Books/Manga/Genres - Horror [M].png",
    "Science fiction": "imgs/Books/Manga/Genres - Science Fiction [M].png",
    Sports: "imgs/Books/Manga/Genres - Sports [M].png",
    Mystery: "imgs/Books/Manga/Genres - Mystery [M].png",
    Comedy: "imgs/Books/Manga/Genres - Comedy [M].png",
    "Historical fiction":
      "imgs/Books/Manga/Genres - Historical Fiction [M].png",
  },
  globals: {
    Mobile:
      "https://i.etsystatic.com/42571958/r/il/dc037c/5669149603/il_1080xN.5669149603_lf6q.jpg",
    "Kanye West":
      "https://i.guim.co.uk/img/static/sys-images/Guardian/Pix/pictures/2015/6/19/1434708090471/1c912231-6c94-4b10-afa3-8828f5a3ed7f-620x372.jpeg?width=465&dpr=1&s=none&crop=none",
    "MIKE DEAN":
      "https://www.rollingstone.com/wp-content/uploads/2025/10/Mike-Dean-LEAD.jpg",
    Steam:
      "https://store.fastly.steamstatic.com/public/shared/images/responsive/steam_share_image.jpg",
    Nintendo:
      "https://i.pinimg.com/736x/f4/17/f2/f417f2197cee8cf7db2120edfb61a617.jpg",
    Playstation:
      "https://static0.srcdn.com/wordpress/wp-content/uploads/2025/08/playstation-logo-shapes.jpg?w=1600&h=1200&fit=crop",
    Xbox: "https://static0.polygonimages.com/wordpress/wp-content/uploads/chorus/uploads/chorus_asset/file/23179404/jbareham_220118_ecl1087_stock_xbox_0002.jpg",
  },
};
// Shared by artist cards and autocomplete when providers have no artwork.
export const FALLBACK_ARTIST_IMAGE = publicAssetUrl(
  "imgs/Default [Artists].png",
);
const FALLBACK_ALBUM_IMAGE = publicAssetUrl("imgs/Default [Albums].png");
// Helper: Safely retrieve namespaced custom images
export function getCustomImage(name, mediaType = "music") {
  if (!name) return null;
  const image = customImages[mediaType]?.[name] || customImages.globals?.[name];
  if (!image) return null;
  return image.startsWith("http") ? image : publicAssetUrl(image);
}

// Format genre title: "hip-hop" -> "Hip-Hop", "pop" -> "Pop"
export function formatGenreName(str) {
  if (!str) return "";
  return str
    .split(/[-_\s]+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join("-")
    .replace(/R&b/gi, "R&B");
}
export function formatArtistDisplayName(name) {
  const artistAliases = {
    traviscott: "Travis Scott",
    jacqueswebsterii: "Travis Scott",
    jacquesbermonwebsterii: "Travis Scott",
    aubreygraham: "Drake",
    aubreydrakegraham: "Drake",
    jayz: "JAY-Z",
    youngjeezy: "Jeezy",
  };
  const normalizedName = name
    ?.toLowerCase()
    .replace(/ÿ/g, "y")
    .replace(/[^a-z0-9]/g, "");
  if (normalizedName && artistAliases[normalizedName]) {
    return artistAliases[normalizedName];
  }
  return name;
}
function normalizeArtistName(name) {
  return name?.toLowerCase().replace(/[^a-z0-9]/g, "") || "";
}

const spotifyArtistIdentityCache = new Map();

// Get Spotify Token
export async function getSpotifyAccessToken() {
  if (!SPOTIFY_CLIENT_ID || !SPOTIFY_CLIENT_SECRET) return null;
  try {
    const res = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization:
          "Basic " + btoa(`${SPOTIFY_CLIENT_ID}:${SPOTIFY_CLIENT_SECRET}`),
      },
      body: "grant_type=client_credentials",
    });
    const data = await res.json();
    return data.access_token;
  } catch {
    return null;
  }
}

export async function resolveSpotifyArtistIdentity(artistName, token) {
  if (!artistName || !token) return null;

  const cacheKey = normalizeArtistName(artistName);
  if (!spotifyArtistIdentityCache.has(cacheKey)) {
    const request = (async () => {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);
      try {
        const params = new URLSearchParams({
          q: artistName,
          type: "artist",
          limit: "10",
        });
        const url = `https://api.spotify.com/v1/search?${params.toString()}`;
        const response = await cachedPublicResponse(
          url,
          () =>
            fetch(url, {
              headers: { Authorization: `Bearer ${token}` },
              signal: controller.signal,
            }),
          controller.signal,
        );
        if (!response.ok) {
          spotifyArtistIdentityCache.delete(cacheKey);
          console.warn(
            `Spotify artist identity search failed for "${artistName}": ${response.status}`,
          );
          return null;
        }

        const candidates = (await response.json()).artists?.items || [];
        const normalizedName = normalizeArtistName(artistName);
        const exactCandidate = candidates.find(
          (candidate) => normalizeArtistName(candidate.name) === normalizedName,
        );
        if (!exactCandidate) return null;
        return {
          id: exactCandidate.id,
          name: exactCandidate.name,
          imageUrl: exactCandidate.images?.[0]?.url || "",
        };
      } catch (error) {
        spotifyArtistIdentityCache.delete(cacheKey);
        console.warn(
          `Spotify artist identity search failed for "${artistName}":`,
          error,
        );
        return null;
      } finally {
        clearTimeout(timeoutId);
      }
    })();
    spotifyArtistIdentityCache.set(cacheKey, request);
  }

  return spotifyArtistIdentityCache.get(cacheKey);
}

// Master Artist Image Resolver
export async function resolveArtistImage(
  artistName,
  spotifyToken,
  {
    skipWikipedia = false,
    spotifyImageFallback = "",
    artistId = null,
    artistNameAmbiguous = false,
    signal,
  } = {},
) {
  if (signal?.aborted) throw new DOMException("Request cancelled.", "AbortError");
  if (!artistName) return FALLBACK_ARTIST_IMAGE;

  const canonicalName = artistNameAmbiguous
    ? artistName
    : formatArtistDisplayName(artistName);
  const custom = artistNameAmbiguous
    ? null
    : getCustomImage(canonicalName, "music");
  if (custom) return custom;

  try {
    const deezerImage = await fetchDeezerArtistImage(
      canonicalName,
      artistId,
      artistNameAmbiguous,
      { signal },
    );
    if (deezerImage) return deezerImage;
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    console.warn(
      `Could not load the Deezer image for ${canonicalName}:`,
      error,
    );
  }

  if (artistNameAmbiguous) return FALLBACK_ARTIST_IMAGE;
  if (spotifyImageFallback) return spotifyImageFallback;

  const spotifyArtist = await resolveSpotifyArtistIdentity(
    canonicalName,
    spotifyToken,
  );
  if (signal?.aborted) throw new DOMException("Request cancelled.", "AbortError");
  if (spotifyArtist?.imageUrl) return spotifyArtist.imageUrl;

  if (!skipWikipedia) {
    try {
      const wikiDetails = await fetchWikipediaArtistSummary(canonicalName, { signal });
      if (wikiDetails.imageUrl) return wikiDetails.imageUrl;
    } catch (error) {
      if (error?.name === "AbortError") throw error;
      console.warn(
        `Could not load the Wikipedia image for ${canonicalName}:`,
        error,
      );
    }
  }

  return FALLBACK_ARTIST_IMAGE;
}

function createHomeItem(
  id,
  name,
  type,
  rawImageUrl,
  fallbackUrl,
  extraProps = {},
) {
  const finalImage =
    rawImageUrl &&
    rawImageUrl.trim() !== "" &&
    !rawImageUrl.includes("2a96cbd8b46e442fc41c2b86b821562f")
      ? rawImageUrl
      : fallbackUrl;

  return {
    id,
    name,
    title: name,
    type,
    imageUrl: finalImage,
    image: finalImage,
    images: [{ url: finalImage }],
    icons: [{ url: finalImage }],
    ...extraProps,
  };
}

// Featured music combines Apple charts with artist identity and artwork lookups.
async function fetchAppleMusicChart(chartType, signal) {
  const chartName = chartType === "songs" ? "topsongs" : "topalbums";
  const url = `https://itunes.apple.com/us/rss/${chartName}/limit=${FEATURED_CHART_SIZE}/json`;
  const response = await fetchAppleCatalog(url, signal);
  if (!response.ok) {
    throw new Error(`iTunes chart request failed: ${response.status}`);
  }

  const data = await response.json();
  if (!Array.isArray(data.feed?.entry)) {
    throw new Error("iTunes chart response did not include results.");
  }

  return data.feed.entry.map((entry) => {
    const artistUrl = entry["im:artist"]?.attributes?.href || "";
    const artistId = artistUrl.match(/\/(\d+)(?:\?|$)/)?.[1] || null;
    const images = entry["im:image"] || [];
    const links = Array.isArray(entry.link)
      ? entry.link
      : entry.link
        ? [entry.link]
        : [];
    const categories = Array.isArray(entry.category)
      ? entry.category
      : [entry.category];

    return {
      id: entry.id?.attributes?.["im:id"] || "",
      name: entry["im:name"]?.label || "",
      artistName: entry["im:artist"]?.label || "",
      artistId,
      artistUrl,
      releaseDate: entry["im:releaseDate"]?.label || null,
      artworkUrl100: images[images.length - 1]?.label || "",
      url:
        links.find((link) => link.attributes?.rel === "alternate")?.attributes
          ?.href ||
        entry.id?.label ||
        "",
      genres: categories
        .map((category) => category?.attributes?.label)
        .filter(Boolean)
        .map((name) => ({ name })),
    };
  });
}

function getFeaturedChartImage(artworkUrl) {
  return artworkUrl?.replace(/\/\d+x\d+bb\./, "/1000x1000bb.") || "";
}

function createFeaturedMusicItem(entry, type) {
  const imageUrl = getFeaturedChartImage(entry.artworkUrl100);
  const genres = (entry.genres || [])
    .map((genre) => genre.name)
    .filter((genre) => genre && genre !== "Music");
  const commonDetails = {
    artist: entry.artistName,
    artistId: entry.artistId,
    releaseDate: entry.releaseDate || null,
    externalUrl: entry.url || "",
    genres,
  };

  if (type === "song") {
    return createHomeItem(
      entry.id,
      entry.name,
      "song",
      imageUrl,
      FALLBACK_ALBUM_IMAGE,
      { ...commonDetails, trackId: entry.id },
    );
  }

  return createHomeItem(
    entry.id,
    entry.name,
    "album",
    imageUrl,
    FALLBACK_ALBUM_IMAGE,
    {
      ...commonDetails,
      collectionId: entry.id,
    },
  );
}

function getChartArtists(songEntries, albumEntries) {
  const artists = new Map();

  for (const entries of [songEntries, albumEntries]) {
    entries.forEach((entry, index) => {
      if (!entry.artistName) return;

      const key = normalizeArtistName(entry.artistName);
      const existing = artists.get(key) || {
        id: entry.artistId || key,
        name: entry.artistName,
        artistId: entry.artistId || null,
        externalUrl: entry.artistUrl || "",
        chartAppearances: 0,
        chartPositionScore: 0,
        primaryGenreName:
          entry.genres?.find((genre) => genre.name !== "Music")?.name || "",
      };

      existing.chartAppearances += 1;
      existing.chartPositionScore += entries.length - index;
      if (!existing.artistId && entry.artistId)
        existing.artistId = entry.artistId;
      if (!existing.externalUrl && entry.artistUrl) {
        existing.externalUrl = entry.artistUrl;
      }
      artists.set(key, existing);
    });
  }

  return [...artists.values()]
    .sort(
      (left, right) =>
        right.chartAppearances - left.chartAppearances ||
        right.chartPositionScore - left.chartPositionScore ||
        left.name.localeCompare(right.name),
    )
    .slice(0, FEATURED_ITEM_COUNT);
}

export async function fetchFeaturedMusicContent(signal) {
  const [songEntries, albumEntries] = await Promise.all([
    fetchAppleMusicChart("songs", signal),
    fetchAppleMusicChart("albums", signal),
  ]);
  const songs = songEntries
    .filter((entry) => entry.id && entry.name && entry.artistName)
    .map((entry) => createFeaturedMusicItem(entry, "song"));
  const albums = albumEntries
    .filter((entry) => entry.id && entry.name && entry.artistName)
    .map((entry) => createFeaturedMusicItem(entry, "album"));
  const recentCutoff = Date.now() - RECENT_RELEASE_DAYS * 24 * 60 * 60 * 1000;
  const recentReleases = [...songs, ...albums]
    .filter((item) => {
      const releaseTime = Date.parse(item.releaseDate || "");
      return (
        Number.isFinite(releaseTime) &&
        releaseTime >= recentCutoff &&
        releaseTime <= Date.now()
      );
    })
    .sort(
      (left, right) =>
        Date.parse(right.releaseDate) - Date.parse(left.releaseDate),
    )
    .slice(0, FEATURED_ITEM_COUNT);

  const artists = await Promise.all(
    getChartArtists(songEntries, albumEntries).map(async (artist) => {
      const imageUrl = await resolveArtistImage(artist.name, null, {
        artistId: artist.artistId,
        signal,
      });
      return createHomeItem(
        artist.id,
        artist.name,
        "artist",
        imageUrl,
        FALLBACK_ARTIST_IMAGE,
        {
          artistId: artist.artistId,
          itunesArtistName: artist.name,
          primaryGenreName: artist.primaryGenreName,
          genres: artist.primaryGenreName ? [artist.primaryGenreName] : [],
          externalUrl: artist.externalUrl,
        },
      );
    }),
  );

  return {
    artists,
    songs: songs.slice(0, FEATURED_ITEM_COUNT),
    albums: albums.slice(0, FEATURED_ITEM_COUNT),
    recentReleases,
  };
}

// Featured games scan IGDB pages and retain eligible platform-exclusive titles.
async function fetchIgdbFeaturedGames(filters, exclusivePlatformIds, signal) {
  const params = new URLSearchParams({
    page_size: String(
      exclusivePlatformIds
        ? FEATURED_EXCLUSIVE_GAME_PAGE_SIZE
        : FEATURED_GAME_PAGE_SIZE,
    ),
    esrb_rating: [...FEATURED_GAME_ESRB_RATINGS].join(","),
    ...filters,
  });
  let nextParams = params;
  let pagesFetched = 0;
  const maxPages = exclusivePlatformIds ? FEATURED_EXCLUSIVE_GAME_MAX_PAGES : 1;
  const games = [];

  while (
    nextParams &&
    pagesFetched < maxPages &&
    games.length < FEATURED_ITEM_COUNT
  ) {
    const requestParams = Object.fromEntries(nextParams);
    const data = await igdbFetch("/games", requestParams, signal);
    if (!Array.isArray(data.results)) {
      throw new Error("IGDB featured games response did not include results.");
    }

    games.push(
      ...data.results
        .filter(
          (game) =>
            game.id &&
            game.name &&
            game.slug &&
            FEATURED_GAME_ESRB_RATINGS.has(game.esrb_rating?.slug) &&
            !isAdultsOnlyGame(game) &&
            !hasExplicitAdultContentHints(game) &&
            (!exclusivePlatformIds ||
              isGameExclusiveToPlatforms(game, exclusivePlatformIds)),
        )
        .map((game) => ({
          ...game,
          id: String(game.id),
          title: game.name,
          type: "game",
          imageUrl: game.background_image || FALLBACK_GAME_IMAGE,
          externalUrl: game.url || `https://www.igdb.com/games/${game.slug}`,
          releaseDate: game.released || null,
          rating: game.rating ? `${game.rating}/5` : null,
          esrbRating: game.esrb_rating?.name || null,
          genres: game.genres?.map((genre) => genre.slug || genre.name) || [],
          developers:
            game.developers?.map((developer) => developer.name).join(", ") ||
            null,
          platforms:
            game.platforms
              ?.map((platform) => platform.platform?.name)
              .filter(Boolean)
              .join(", ") || null,
          ratingCount: game.rating_count || 0,
        })),
    );

    if (exclusivePlatformIds && typeof data.next === "string") {
      const next = new URL(data.next);
      if (
        next.origin !== new URL(import.meta.env.VITE_IGDB_WORKER_URL).origin ||
        next.pathname !== "/games"
      ) {
        throw new Error("IGDB returned an invalid featured games page.");
      }
      nextParams = next.searchParams;
    } else {
      nextParams = null;
    }
    pagesFetched += 1;
  }

  return games.slice(0, FEATURED_ITEM_COUNT);
}

export async function fetchFeaturedGameContent(signal) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) controller.abort();
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    const today = new Date();
    const todayDate = today.toISOString().slice(0, 10);
    const year = today.getUTCFullYear();
    const decadeRange = `${FEATURED_GAME_DECADE_START_YEAR}-01-01,${todayDate}`;
    const [popularByConsole, popularSteam] = await Promise.all([
      Promise.all(
        FEATURED_GAME_CONSOLES.map(
          async ({ name, platformIds, allowedPlatformIds }) => ({
            platform: name,
            items: await cachedHomeGameContent(
              `featured:${name}`,
              Array.isArray,
              () =>
                fetchIgdbFeaturedGames(
                  {
                    dates: decadeRange,
                    ordering: "-added",
                    platforms: [...new Set(platformIds)].join(","),
                  },
                  allowedPlatformIds,
                  controller.signal,
                ),
              controller.signal,
            ),
          }),
        ),
      ),
      cachedHomeGameContent(
        "featured:Steam",
        Array.isArray,
        () =>
          fetchIgdbFeaturedGames(
            {
              ordering: "-added",
              platforms: String(PLATFORM_IDS.pc[0]),
            },
            undefined,
            controller.signal,
          ),
        controller.signal,
      ),
    ]);

    return { year, popularByConsole, popularSteam };
  } finally {
    controller.abort();
    signal?.removeEventListener("abort", cancel);
  }
}

// Build the music categories from iTunes, applying shared image fallbacks.
export async function fetchHomeMusicContent(signal) {
  const spotifyToken = await getSpotifyAccessToken();
  if (signal?.aborted) throw new DOMException("Request cancelled.", "AbortError");

  const chosenGenres = [
    "pop",
    "hip-hop",
    "rock",
    "r&b",
    "alternative",
    "country",
    "metal",
    "indie",
    "jazz",
    "blues",
  ];
  const chosenArtists = [
    "Kendrick Lamar",
    "Drake",
    "Eminem",
    "Kanye West",
    "The Weeknd",
    "Radiohead",
    "Frank Ocean",
    "Tyler, The Creator",
    "Billie Eilish",
    "Michael Jackson",
  ];
  const [genresData, artistsData, albumsData] = await Promise.all([
    Promise.all(
      chosenGenres.map(async (genre) => {
        const formattedName = formatGenreName(genre);
        const customImg = getCustomImage(formattedName, "music");

        return createHomeItem(
          genre,
          formattedName,
          "genre",
          customImg,
          FALLBACK_ALBUM_IMAGE,
          {},
        );
      }),
    ),
    Promise.all(
      chosenArtists.map(async (artistName) => {
        const { items } = await searchItunes("musicArtist", artistName, {
          limit: 50,
          signal,
        });
        const artist =
          items.find(
            (item) =>
              normalizeArtistName(item.artistName) ===
              normalizeArtistName(artistName),
          ) || items[0];
        const resolvedImg = await resolveArtistImage(artistName, spotifyToken, {
          artistId: artist?.artistId,
          signal,
        });
        const displayName = formatArtistDisplayName(
          artist?.artistName || artistName,
        );
        const artistImage = resolvedImg;

        return createHomeItem(
          artist?.artistId || artistName,
          displayName,
          "artist",
          artistImage,
          FALLBACK_ARTIST_IMAGE,
          {
            artistId: artist?.artistId,
            itunesArtistName: artist?.artistName || artistName,
            primaryGenreName: artist?.primaryGenreName || "",
            genres: artist?.primaryGenreName ? [artist.primaryGenreName] : [],
            externalUrl: artist?.artistLinkUrl || "",
          },
        );
      }),
    ),
    Promise.all(
      HOME_MUSIC_ALBUMS.map(async ({ artist, album }) => {
        const { items } = await searchItunes("album", `${album} ${artist}`, {
          limit: 50,
          signal,
        });
        const exactMatches = items.filter(
          (item) =>
            normalizeArtistName(item.collectionName) ===
              normalizeArtistName(album) &&
            normalizeArtistName(item.artistName) ===
              normalizeArtistName(artist),
        );
        let albumData =
          exactMatches.find((item) => item.artworkUrl100) || exactMatches[0];
        if (!albumData) {
          let artistRecord = items.find(
            (item) =>
              item.artistId &&
              normalizeArtistName(item.artistName) ===
                normalizeArtistName(artist),
          );
          if (!artistRecord) {
            const artistResults = await searchItunes("musicArtist", artist, {
              limit: 10,
              signal,
            });
            artistRecord = artistResults.find(
              (item) =>
                normalizeArtistName(item.artistName) ===
                normalizeArtistName(artist),
            );
          }
          if (artistRecord?.artistId) {
            const artistAlbums = await lookupItunes(
              artistRecord.artistId,
              "album",
              { limit: 200, signal },
            );
            albumData = artistAlbums.find(
              (item) =>
                item.wrapperType === "collection" &&
                normalizeArtistName(item.collectionName) ===
                  normalizeArtistName(album) &&
                normalizeArtistName(item.artistName) ===
                  normalizeArtistName(artist),
            );
          }
        }
        const spotifyAlbum =
          !albumData?.artworkUrl100 ||
          !albumData?.trackCount ||
          !albumData?.primaryGenreName
            ? await searchSpotifyItem("album", album, artist, spotifyToken)
            : null;
        let artistGenre = "";
        if (!albumData?.primaryGenreName && !spotifyAlbum?.genres?.length) {
          try {
            const artistResults = await searchItunes("musicArtist", artist, {
              limit: 50,
              signal,
            });
            const artistRecord = artistResults.find(
              (item) =>
                normalizeArtistName(item.artistName) ===
                normalizeArtistName(artist),
            );
            artistGenre = artistRecord?.primaryGenreName || "";
          } catch (error) {
            if (error?.name === "AbortError") throw error;
            console.warn(`Could not load the genre for ${artist}:`, error);
          }
        }
        const primaryGenreName =
          albumData?.primaryGenreName ||
          spotifyAlbum?.genres?.[0] ||
          artistGenre;
        const trackCount =
          Number(albumData?.trackCount) || spotifyAlbum?.trackCount || null;
        const rawImg =
          albumData?.artworkUrl100?.replace(/\/\d+x\d+bb\./, "/1000x1000bb.") ||
          spotifyAlbum?.imageUrl ||
          "";
        const fallback = getCustomImage(album, "music") || FALLBACK_ALBUM_IMAGE;

        return createHomeItem(
          albumData?.collectionId || `${album}-${artist}`,
          albumData?.collectionName || album,
          "album",
          rawImg,
          fallback,
          {
            artist: albumData?.artistName || artist,
            collectionId: albumData?.collectionId || null,
            spotifyAlbumId: spotifyAlbum?.albumId || null,
            primaryGenreName,
            genres: albumData?.primaryGenreName
              ? [albumData.primaryGenreName]
              : spotifyAlbum?.genres?.length
                ? spotifyAlbum.genres
                : artistGenre
                  ? [artistGenre]
                  : [],
            trackCount,
            itemCount: trackCount ? `${trackCount} tracks` : null,
            releaseDate:
              albumData?.releaseDate?.slice(0, 10) ||
              spotifyAlbum?.releaseDate ||
              null,
            externalUrl:
              albumData?.collectionViewUrl ||
              (spotifyAlbum?.matched ? spotifyAlbum.url : ""),
          },
        );
      }),
    ),
  ]);

  return {
    genres: genresData,
    artists: artistsData,
    albums: albumsData,
  };
}

// Load each curated game item independently so partial provider failures remain visible.
export async function fetchHomeGameContent(signal) {
  const chosenGameGenres = [
    "action",
    "adventure",
    "platformer",
    "shooter",
    "simulation",
    "fighting",
    "racing",
    "casual",
    "indie",
    "sports",
  ];
  const chosenGames = [
    "grand-theft-auto-v",
    "call-of-duty",
    "the-last-of-us",
    "minecraft--1",
    "marvels-spider-man",
    "super-mario-odyssey",
    "resident-evil-4",
    "borderlands-2",
    "the-legend-of-zelda-breath-of-the-wild",
    "fortnite",
  ];
  const chosenConsoleIds = [6, 48, 49, 130, 39];
  const chosenConsoleNames = [
    "Steam",
    "Playstation",
    "Xbox",
    "Nintendo",
    "Mobile",
  ];

  const fetchHomeGameItem = async (path) => {
    return cachedHomeGameContent(
      `item:${path}`,
      (item) => item && typeof item.name === "string" && !!item.name.trim(),
      () => igdbFetch(path, {}, signal),
      signal,
    );
  };
  const sections = await Promise.all(
    [
      chosenGameGenres.map((slug) => fetchHomeGameItem(`/genres/${slug}`)),
      chosenGames.map((slug) => fetchHomeGameItem(`/games/${slug}`)),
      chosenConsoleIds.map((id) => fetchHomeGameItem(`/platforms/${id}`)),
    ].map((requests) => Promise.allSettled(requests)),
  );
  if (signal?.aborted)
    throw new DOMException("Request cancelled.", "AbortError");
  const [genreResults, gameResults, consoleResults] = sections;
  const sectionError = (results) => {
    const failed = results.filter((result) => result.status === "rejected");
    if (failed.length) {
      console.warn(
        "Some IGDB home content could not be loaded:",
        failed[0].reason,
      );
      return failed[0].reason;
    }
    return null;
  };
  const rawGameGenres = genreResults.flatMap((result) =>
    result.status === "fulfilled" ? [result.value] : [],
  );
  const rawGamesData = gameResults.flatMap((result) =>
    result.status === "fulfilled" ? [result.value] : [],
  );

  // Format Game Genres
  const gameGenreData = rawGameGenres.map((genre) => {
    const formattedName = genre.name || formatGenreName(genre.slug);
    const customImg = getCustomImage(formattedName, "game");

    return {
      ...genre,
      type: "game-genre",
      name: formattedName,
      description: getGameGenreDescription(genre),
      image_background:
        customImg || genre.image_background || FALLBACK_ALBUM_IMAGE,
      imageUrl: customImg || genre.image_background || FALLBACK_ALBUM_IMAGE,
    };
  });

  // Format Games (Checks globals first for GTA V, Mario, Fortnite, etc.)
  const gamesData = rawGamesData.map((game) => {
    const customImg =
      getCustomImage(game.name, "globals") || getCustomImage(game.name, "game");
    // Extract Developers
    const developersList =
      game.developers?.map((d) => d.name).join(", ") || null;
    // Extract Platforms
    const platformsList =
      game.platforms?.map((p) => p.platform.name).join(", ") || null;
    const esrbRatingName = game.esrb_rating?.name || null;

    const rawDesc = game.description_raw || game.description || "";

    const cleanBio = rawDesc
      ? rawDesc.replace(/<a\b[^>]*>(.*?)<\/a>/gi, "").trim()
      : null;

    return {
      ...game,
      type: "game",
      slug: game.slug || game.name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      background_image:
        customImg || game.background_image || FALLBACK_GAME_IMAGE,
      imageUrl: customImg || game.background_image || FALLBACK_GAME_IMAGE,
      description: cleanBio,
      about: cleanBio,
      developers: developersList,
      esrbRating: esrbRatingName,
      platforms: platformsList,
    };
  });

  // Format Consoles
  // Mark these as console cards so the modal loads platform descriptions and exclusives.
  const consolesWithNames = consoleResults.flatMap((result, idx) => {
    if (result.status !== "fulfilled") return [];
    const console = result.value;
    const consoleName = chosenConsoleNames[idx];
    const family = consoleName === "Steam" ? "pc" : consoleName.toLowerCase();
    const customImg = getCustomImage(consoleName, "globals");
    const description = getConsoleDescription(consoleName, console);

    return [
      {
        ...console,
        type: "console",
        name: consoleName,
        platformIds: PLATFORM_IDS[family] || [console.id],
        description,
        summary: description,
        image_background:
          customImg || console.image_background || FALLBACK_ALBUM_IMAGE,
        imageUrl: customImg || console.image_background || FALLBACK_ALBUM_IMAGE,
      },
    ];
  });

  return {
    content: {
      genres: gameGenreData,
      popular: gamesData,
      consoles: consolesWithNames,
    },
    errors: {
      genres: sectionError(genreResults),
      popular: sectionError(gameResults),
      consoles: sectionError(consoleResults),
    },
  };
}
