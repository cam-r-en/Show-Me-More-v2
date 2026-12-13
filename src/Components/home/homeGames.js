import {
  isGameExclusiveToPlatforms,
  PLATFORM_IDS,
} from "../itemResults/games/platformIds.js";
import {
  FALLBACK_GAME_IMAGE,
  hasExplicitAdultContentHints,
  isAdultsOnlyGame,
  igdbFetch,
} from "../itemResults/games/gameResults.js";
import { getGameGenreDescription } from "../itemResults/games/gameGenreDescriptions.js";
import { getConsoleDescription } from "../itemResults/games/consoleDescriptions.js";
import {
  FEATURED_EXCLUSIVE_GAME_MAX_PAGES,
  FEATURED_EXCLUSIVE_GAME_PAGE_SIZE,
  FEATURED_GAME_DECADE_START_YEAR,
  FEATURED_GAME_ESRB_RATINGS,
  HOME_CONSOLE_IDS,
  HOME_CONSOLE_NAMES,
  HOME_GAME_GENRES,
  HOME_GAMES,
} from "./homeGameData.js";
import {
  FALLBACK_ALBUM_IMAGE,
  FEATURED_ITEM_COUNT,
  formatGenreName,
  getCustomImage,
} from "./homeShared.js";

const FEATURED_GAME_PAGE_SIZE = FEATURED_ITEM_COUNT * 3;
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

// Load each curated game item independently so partial provider failures remain visible.
export async function fetchHomeGameContent(signal) {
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
      HOME_GAME_GENRES.map((slug) => fetchHomeGameItem(`/genres/${slug}`)),
      HOME_GAMES.map((slug) => fetchHomeGameItem(`/games/${slug}`)),
      HOME_CONSOLE_IDS.map((id) => fetchHomeGameItem(`/platforms/${id}`)),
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
    const consoleName = HOME_CONSOLE_NAMES[idx];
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
