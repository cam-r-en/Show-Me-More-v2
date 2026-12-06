import {
  isGameExclusiveToPlatforms,
  PLATFORM_IDS,
} from "./platformIds.js";
import { createRequestQueue, fetchWithTimeout } from "../../requestQueue.js";
import { cachedCatalogValue } from "../../catalogCache.js";

// Reuse the local placeholder when RAWG has no background artwork for a game.
export const FALLBACK_GAME_IMAGE = `${import.meta.env.BASE_URL}imgs/Default%20%5BGames%5D.png`;

const RAWG_API_KEY = import.meta.env.VITE_RAWG_API_KEY;
const PAGE_SIZE = 30;
const queueRawgRequest = createRequestQueue({ maxConcurrent: 2, intervalMs: 250 });
let rawgUnavailableUntil = 0;
// Less common tags receive greater weight when building a Similar Title profile.
const SIMILARITY_TAG_WEIGHT_BASE = 200000;
// These very common labels describe broad gameplay or Steam features, not a game's identity.
const NON_DESCRIPTIVE_TAGS = new Set([
  "3d",
  "controller",
  "controller-support",
  "full-controller-support",
  "great-soundtrack",
  "multiplayer",
  "online",
  "open-world",
  "atmospheric",
  "action",
  "adventure",
  "casual",
  "overlay",
  "singleplayer",
  "steam-achievements",
  "steam-cloud",
  "steam-leaderboards",
  "steam-trading-cards",
  "vr-mod",
]);
// RAWG often omits age ratings, so explicit-content title/tag hints supplement the rating check.
const ADULT_CONTENT_TAGS = new Set([
  "adult",
  "adultonly",
  "adultsonly",
  "adultcontent",
  "hentai",
  "porn",
  "pornography",
  "erotic",
  "erotica",
  "nsfw",
  "nudity",
  "sexualcontent",
  "sexualthemes",
  "sex",
]);
const EXPLICIT_ADULT_TITLE_PATTERN =
  /\b(?:hentai|porn(?:ography|ographic)?|erotic|erotica|nsfw|nudity|sexual(?:\s+content|\s+themes)?|adult\s+(?:only|game|content))\b/i;

// RAWG filters use slugs and numeric platform IDs instead of the form labels.
const GENRE_SLUGS = {
  rpg: "role-playing-games-rpg",
};

const RAWG_PAGE_SIZE = 40;
// Keep console-exclusive discovery responsive by limiting how many popular RAWG pages we scan.
const MAX_EXCLUSIVE_SCAN_PAGES = 20;
// Ignore sequel numbers and generic title words when checking whether RAWG series results fit.
const SERIES_TITLE_STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "at",
  "by",
  "chapter",
  "collection",
  "definitive",
  "edition",
  "for",
  "in",
  "of",
  "on",
  "part",
  "remake",
  "remastered",
  "the",
  "to",
  "volume",
]);
const ROMAN_NUMERALS = new Set([
  "i",
  "ii",
  "iii",
  "iv",
  "v",
  "vi",
  "vii",
  "viii",
  "ix",
  "x",
]);

// Convert the age-rating labels shown in the form to RAWG's ESRB slugs.
const ESRB_SLUGS = {
  "e everyone": "everyone",
  "e10 everyone 10": "everyone-10-plus",
  "t teen": "teen",
  "m mature": "mature",
};

const DEVELOPER_ALIASES = {
  ea: "Electronic Arts",
};

// "Any" is a form choice, not a filter RAWG should receive.
function isSelected(value) {
  return value && String(value).toLowerCase() !== "any";
}

// Make names comparable even when providers differ in punctuation or capitalization.
function normalizeForComparison(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function getSelectedEsrbRatings(ageRatings) {
  return ageRatings
    .filter(isSelected)
    .map((rating) =>
      ESRB_SLUGS[
        String(rating)
          .toLowerCase()
          .replace(/[()+]/g, "")
          .replace(/\s+/g, " ")
          .trim()
      ],
    )
    .filter(Boolean);
}

function addAdultOnlyQueries(queries, includeAdultOnlyGames) {
  if (!includeAdultOnlyGames) return queries;
  return [
    ...queries,
    ...queries.map((params) => ({
      ...params,
      esrb_rating: "adults-only",
    })),
  ];
}

function normalizeEsrbRating(rating) {
  const normalized = normalizeForComparison(rating);
  return normalized === "everyone10" ? "everyone10plus" : normalized;
}

function getRequestedEsrbRatings(request) {
  if (Array.isArray(request.selectedEsrbRatings)) {
    const selectedRatings = new Set(
      request.selectedEsrbRatings.map(normalizeEsrbRating),
    );
    if (selectedRatings.size > 0 && request.includeAdultOnlyGames) {
      selectedRatings.add(normalizeEsrbRating("adults-only"));
    }
    return selectedRatings;
  }

  const queries = request.queries || [request.params || {}];
  return new Set(
    queries
      .flatMap((params) => String(params.esrb_rating || "").split(","))
      .filter(Boolean)
      .map(normalizeEsrbRating),
  );
}

function matchesSelectedEsrbRating(game, selectedRatings) {
  if (selectedRatings.size === 0) return true;

  const rating = game.esrb_rating?.slug || game.esrb_rating?.name || game.esrbRating;
  return rating && selectedRatings.has(normalizeEsrbRating(rating));
}

// Keep meaningful franchise words, but ignore punctuation, edition labels, and sequel numbers.
function getSeriesTitleTokens(title) {
  return (
    String(title || "")
      .toLowerCase()
      .match(/[a-z0-9]+/g)
      ?.filter(
        (token) =>
          !SERIES_TITLE_STOP_WORDS.has(token) &&
          !ROMAN_NUMERALS.has(token) &&
          !/^\d+$/.test(token),
      ) || []
  );
}

// Require a meaningful title overlap so broad RAWG series endpoints do not mix franchises.
function isLikelySameGameSeries(baseTitleTokens, candidateTitle) {
  const candidateTokens = getSeriesTitleTokens(candidateTitle);
  if (!baseTitleTokens.length || !candidateTokens.length) return false;

  const candidateTokenSet = new Set(candidateTokens);
  const sharedTokens = baseTitleTokens.filter((token) =>
    candidateTokenSet.has(token),
  );
  if (baseTitleTokens.length === 1) return sharedTokens.length === 1;
  if (sharedTokens.length >= 2) return true;

  return (
    sharedTokens.length === 1 &&
    sharedTokens[0] === baseTitleTokens[0] &&
    candidateTokens[0] === baseTitleTokens[0] &&
    baseTitleTokens[0].length >= 5
  );
}

// RAWG exposes this rating in a nested object, while formatted items use a flat field.
export function isAdultsOnlyGame(game) {
  const esrbName =
    game.esrb_rating?.slug ||
    game.esrb_rating?.name ||
    game.esrbRating ||
    "";
  return normalizeForComparison(esrbName).includes("adultsonly");
}

// RAWG often has no ESRB rating for explicit games, so also check titles and content tags.
export function hasExplicitAdultContentHints(game) {
  if (EXPLICIT_ADULT_TITLE_PATTERN.test(game.name || "")) return true;
  return (game.tags || []).some((tag) => {
    const tagValues =
      typeof tag === "string" ? [tag] : [tag.slug, tag.name];
    return tagValues.some((value) =>
      ADULT_CONTENT_TAGS.has(
        normalizeForComparison(value).replace(/\d+$/, ""),
      ),
    );
  });
}

// Most form genre names already match RAWG slugs; RPG is the exception.
function toSlug(value) {
  const normalized = value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return GENRE_SLUGS[normalized] || normalized;
}

// Keep RAWG results in the shared item shape used by cards and the detail modal.
function formatGame(game) {
  return {
    id: String(game.id),
    type: "game",
    slug: game.slug,
    title: game.name,
    name: game.name,
    subtitle: game.metacritic ? `Metacritic: ${game.metacritic}` : "No Rating",
    genres: game.genres?.map((genre) => genre.name) || [],
    platforms: game.platforms?.map((platform) => platform.platform.name).join(", ") || null,
    imageUrl: game.background_image || FALLBACK_GAME_IMAGE,
    externalUrl: `https://rawg.io/games/${game.slug}`,
    released: game.released || null,
    rating: game.rating ? `${game.rating}/5` : null,
    esrbRating: game.esrb_rating?.name || null,
    developers: game.developers?.map((developer) => developer.name).join(", ") || null,
    followers: game.added ? `${Number(game.added).toLocaleString()} players` : null,
  };
}

export async function fetchGameSuggestions(query) {
  // Use RAWG for suggestions, but only keep names that actually contain the typed text.
  const data = await rawgFetch("/games", { search: query, page_size: 40 });
  const normalizedQuery = normalizeForComparison(query);
  return (data.results || [])
    .filter((game) =>
      normalizeForComparison(game.name).includes(normalizedQuery),
    )
    .slice(0, 8)
    .map(formatGame);
}

// Centralize API-key validation, query-string construction, and HTTP errors.
export async function rawgFetch(path, params = {}, signal) {
  if (!RAWG_API_KEY) {
    throw new Error("Missing RAWG API key.");
  }

  const searchParams = new URLSearchParams({ key: RAWG_API_KEY });
  Object.entries(params).forEach(([name, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      searchParams.set(name, String(value));
    }
  });

  const cacheParams = new URLSearchParams(searchParams);
  cacheParams.delete("key");
  cacheParams.sort();
  return cachedCatalogValue(`rawg:${path}?${cacheParams}`, () => queueRawgRequest(async () => {
    if (Date.now() < rawgUnavailableUntil) {
      throw new Error("RAWG API error: 429. Please wait before trying again.");
    }
    let response;
    try {
      response = await fetchWithTimeout(`https://api.rawg.io/api${path}?${searchParams}`, {
        signal,
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      console.warn("RAWG network request failed:", error);
      throw new Error(`RAWG network error: ${error.message}`);
    }
    if (response.status === 429) {
      const retryAfter = response.headers?.get("Retry-After");
      const seconds = Number(retryAfter);
      const retryAt = retryAfter && !Number.isFinite(seconds)
        ? Date.parse(retryAfter)
        : Date.now() + (Number.isFinite(seconds) ? seconds * 1000 : 0);
      rawgUnavailableUntil = Math.max(Date.now() + 30000, retryAt || 0);
    }
    if (response.status === 401) {
      throw new Error(
        "RAWG returned 401. Check whether RAWG is available; if it is, verify VITE_RAWG_API_KEY in .env.",
      );
    }
    if (!response.ok) {
      throw new Error(`RAWG API error: ${response.status} ${response.statusText}`);
    }
    try {
      const data = await response.json();
      for (const field of ["next", "previous"]) {
        if (typeof data?.[field] === "string") {
          const link = new URL(data[field]);
          link.searchParams.delete("key");
          data[field] = link.toString();
        }
      }
      return data;
    } catch (error) {
      if (signal?.aborted) throw error;
      console.warn("RAWG returned an invalid response:", error);
      throw new Error("RAWG returned an invalid response.");
    }
  }, signal), {
    signal,
    validate: (data) => data && typeof data === "object" && !Array.isArray(data) &&
      !data.error && (path === "/games" || path === "/developers" || path === "/publishers" || path.endsWith("/game-series")
        ? Array.isArray(data.results)
        : typeof data.name === "string"),
  });
}

// A company can be listed as a developer, a publisher, or both in RAWG.
async function resolveCompanyIds(endpoint, companies, signal) {
  const resolved = await Promise.all(
    companies.map(async (company) => {
      const searchTerm = DEVELOPER_ALIASES[company.toLowerCase()] || company;
      const data = await rawgFetch(endpoint, {
        search: searchTerm,
        page_size: 40,
      }, signal);
      const normalize = (name) => name.toLowerCase().replace(/[^a-z0-9]/g, "");
      const query = normalize(searchTerm);
      // Include matching subsidiary records, such as Rockstar North and Rockstar San Diego.
      const ids = (data.results || [])
        .filter((item) => normalize(item.name).startsWith(query))
        .map((item) => item.id);
      return { name: company, ids };
    }),
  );
  return resolved;
}

// Convert the game-specific selections passed from the form into RAWG filters.
async function getGameFilters(searchData, signal) {
  const genres = searchData.genres || searchData.favoriteGenres || [];
  const platforms = searchData.platforms || searchData.preferrableConsole || [];
  const developers = searchData.developers || searchData.preferrableDevelopers || [];
  const ageRatings = searchData.ageRatings || searchData.ageRating || [];

  const selectedGenres = genres.filter(isSelected);
  const selectedPlatforms = platforms.filter(isSelected);
  const selectedDevelopers = developers.filter(isSelected);
  const selectedEsrbRatings = getSelectedEsrbRatings(
    ageRatings,
  );

  // Expand a family label such as PlayStation into all its RAWG platform IDs.
  const platformQueries = selectedPlatforms.flatMap((platform) => {
    if (typeof platform === "number" || /^\d+$/.test(String(platform))) {
      const numericPlatform = Number(platform);
      const matchingFamilies = Object.entries(PLATFORM_IDS)
        .filter(([, ids]) => ids.includes(numericPlatform))
        .map(([family]) => family);
      return matchingFamilies.length
        ? matchingFamilies.map((family) => ({
            platforms: [...new Set(PLATFORM_IDS[family])].join(","),
          }))
        : [{ platforms: String(numericPlatform) }];
    }

    const family = platform.toLowerCase();
    const ids = PLATFORM_IDS[family];
    return ids?.length ? [{ platforms: [...new Set(ids)].join(",") }] : [];
  });
  // Apply shared filters to every generated query; leave ESRB unset for "Any".
  const params = {};
  if (selectedEsrbRatings.length) {
    params.esrb_rating = [...new Set(selectedEsrbRatings)].join(",");
  }
  params.exclude_additions = true;
  params.ordering = "-added";

  const genreFilters = selectedGenres.length
    ? selectedGenres.map((genre) => toSlug(genre))
    : [null];
  if (!selectedDevelopers.length) {
    const baseQueries = platformQueries.length
      ? platformQueries
      : [{}];
    return baseQueries.flatMap((platformParams) =>
      genreFilters.map((genre) => ({
        ...params,
        ...platformParams,
        ...(genre ? { genres: genre } : {}),
      })),
    );
  }

  // Search both company roles because RAWG may classify a company differently per title.
  const [developerMatches, publisherMatches] = await Promise.all([
    resolveCompanyIds("/developers", selectedDevelopers, signal),
    resolveCompanyIds("/publishers", selectedDevelopers, signal),
  ]);
  const missing = selectedDevelopers.filter(
    (company, index) =>
      !developerMatches[index].ids.length &&
      !publisherMatches[index].ids.length,
  );
  if (missing.length) {
    throw new Error(
      `RAWG could not find these developers or publishers: ${missing.join(", ")}`,
    );
  }

  // Query company roles and genres separately so each selection is an OR match.
  const companyQueries = [];
  const developerIds = [
    ...new Set(developerMatches.flatMap((company) => company.ids)),
  ];
  const publisherIds = [
    ...new Set(publisherMatches.flatMap((company) => company.ids)),
  ];
  if (developerIds.length) {
    companyQueries.push({
      ...params,
      developers: developerIds.join(","),
    });
  }
  if (publisherIds.length) {
    companyQueries.push({
      ...params,
      publishers: publisherIds.join(","),
    });
  }
  const baseQueries = platformQueries.length
    ? platformQueries
    : [{}];
  return baseQueries.flatMap((platformParams) =>
    companyQueries.flatMap((companyParams) =>
      genreFilters.map((genre) => ({
        ...companyParams,
        ...platformParams,
        ...(genre ? { genres: genre } : {}),
      })),
    ),
  );
}

// Store the request and current page with each group so its Load More button can continue it.
function createGroup(name, games, request, page, hasMore) {
  return {
    subgenreName: name,
    items: games.map(formatGame),
    page,
    hasMore,
    // Keep the query details with the group so its Load More button can repeat it.
    request,
  };
}

// Score matching informative tags and genres; rarer tags have larger profile weights.
function getSimilarityScore(game, profile) {
  const gameTagIds = new Set((game.tags || []).map((tag) => String(tag.id)));
  const gameGenreIds = new Set((game.genres || []).map((genre) => String(genre.id)));
  const tagScore = profile.tags.reduce(
    (score, tag) => score + (gameTagIds.has(String(tag.id)) ? tag.weight : 0),
    0,
  );
  const genreScore = profile.genres.reduce(
    (score, genreId) =>
      score +
      (gameGenreIds.has(String(genreId))
        ? profile.tags.length
          ? 0.25
          : 2
        : 0),
    0,
  );
  const matchedTagRatio =
    profile.tags.length
      ? profile.tags.filter((tag) =>
          gameTagIds.has(String(tag.id)),
        ).length / profile.tags.length
      : 0;

  // Shared descriptive tags dominate; genres are only a weak tie-breaker when tags exist.
  return tagScore * 4 + matchedTagRatio * 5 + genreScore;
}

// Fetch every query, merge unique RAWG games, then apply request-specific filters and ranking.
async function fetchGamePage(request, page, signal) {
  const queries = request.queries || [request.params];
  // Keep a separate cursor for each tag/genre query; their result sets end on different pages.
  const queryStates =
    request.queryStates ||
    queries.map((params) => ({ params, page, hasMore: true }));
  const responses = await Promise.all(
    queryStates.map((queryState) =>
      queryState.hasMore
        ? rawgFetch("/games", {
            ...queryState.params,
            page: queryState.page,
            page_size: request.pageSize || PAGE_SIZE,
          }, signal)
        : null,
    ),
  );
  const nextQueryStates = queryStates.map((queryState, index) => {
    const response = responses[index];
    return response
      ? {
          ...queryState,
          page: queryState.page + 1,
          hasMore: Boolean(response.next),
        }
      : queryState;
  });
  const nextRequest = { ...request, queryStates: nextQueryStates };
  const pages = responses.filter(Boolean);
  const selectedEsrbRatings = getRequestedEsrbRatings(request);

  const uniqueGames = new Map();
  pages.forEach((data) => {
    (data.results || []).forEach((game) => {
      if (!matchesSelectedEsrbRating(game, selectedEsrbRatings)) return;

      const isAdultOnly = isAdultsOnlyGame(game);
      if (isAdultOnly && !request.includeAdultOnlyGames) return;
      if (!isAdultOnly && hasExplicitAdultContentHints(game)) return;

      if (
        request.exclusivePlatformIds &&
        !isGameExclusiveToPlatforms(game, request.exclusivePlatformIds)
      ) {
        return;
      }

      uniqueGames.set(String(game.id), game);
    });
  });

  let results = [...uniqueGames.values()];
  if (request.similarity) {
    // Exclude the source game, then put the closest shared-tag matches first.
    const informativeTagIds = new Set(
      (request.similarity.tags || []).map((tag) => String(tag.id)),
    );
    // Genre-only overlap is too broad for recommendations such as Minecraft.
    results = results
      .filter(
        (game) =>
          String(game.id) !== String(request.similarity.gameId) &&
          (!informativeTagIds.size ||
            (game.tags || []).some((tag) =>
              informativeTagIds.has(String(tag.id)),
            )),
      )
      .sort(
        (a, b) =>
          getSimilarityScore(b, request.similarity) -
          getSimilarityScore(a, request.similarity) ||
          (b.rating || 0) - (a.rating || 0) ||
          (b.added || 0) - (a.added || 0),
      );
  } else if (queries.length > 1) {
    results.sort((a, b) => (b.added || 0) - (a.added || 0));
  }

  return {
    ...(pages[0] || {}),
    // Keep every unique match from both searches; truncating here would drop
    // publisher-only games that are not present on the same developer page.
    results,
    next: nextQueryStates.some((queryState) => queryState.hasMore),
    request: nextRequest,
  };
}

// Discover games from the form's genre, platform, company, and rating filters.
async function fetchSearchResults(searchData, signal) {
  // Preserve all valid filter combinations and let fetchGamePage merge/deduplicate them.
  const query = Array.isArray(searchData.query)
    ? searchData.query.join(" ")
    : searchData.query || "";
  const queries = await getGameFilters(searchData, signal);
  const searchTerm = query.trim();
  const includeAdultOnlyGames = Boolean(searchData.includeAdultOnlyGames);

  const request = {
    queries: addAdultOnlyQueries(
      queries.map((params) =>
        searchTerm ? { ...params, search: searchTerm } : params,
      ),
      includeAdultOnlyGames,
    ),
    selectedEsrbRatings: getSelectedEsrbRatings(
      searchData.ageRatings || searchData.ageRating || [],
    ),
    includeAdultOnlyGames,
  };
  const data = await fetchGamePage(request, 1, signal);
  return data.results?.length
    ? [
        createGroup(
          query.trim()
            ? `Search: ${query.trim()}`
            : "Games matching your filters",
          data.results,
          data.request,
          1,
          Boolean(data.next),
        ),
      ]
    : [];
}

// The Consoles subcategory does not need genre/developer query chaining.
// Console discovery scans candidates and verifies platform exclusivity.
async function fetchConsoleResults(searchData, signal) {
  const consoles =
    searchData.platforms?.length
      ? searchData.platforms
      : searchData.consoleTitles || [];
  const selectedConsoles = consoles.filter(isSelected);
  const consoleSelections = selectedConsoles
    .map((consoleName) => {
      if (typeof consoleName === "number" || /^\d+$/.test(String(consoleName))) {
        return {
          name: `Platform ${consoleName}`,
          platformIds: [Number(consoleName)],
        };
      }

      const family =
        consoleName.toLowerCase() === "steam"
          ? "pc"
          : consoleName.toLowerCase();
      return {
        name: consoleName,
        platformIds: PLATFORM_IDS[family] || [],
      };
    })
    .filter((selection) => selection.platformIds.length);

  if (!consoleSelections.length) return [];

  const ageRatings =
    searchData.ageRatings || searchData.ageRating || [];
  const selectedEsrbRatings = getSelectedEsrbRatings(
    ageRatings,
  );
  const includeAdultOnlyGames = Boolean(searchData.includeAdultOnlyGames);

  // Each selected family gets its own group so results stay clearly attributed.
  return Promise.all(
    consoleSelections.map(async ({ name, platformIds: selectedPlatformIds }) => {
      const platformIds = [...new Set(selectedPlatformIds)];
      const request = {
        params: {
          platforms: platformIds.join(","),
          ...(selectedEsrbRatings.length
            ? { esrb_rating: selectedEsrbRatings.join(",") }
            : {}),
          exclude_additions: true,
          ordering: "-added",
        },
        exclusivePlatformIds: platformIds,
        includeAdultOnlyGames,
      };
      const data = await fetchExclusiveConsoleBatch(request, 1, PAGE_SIZE, signal);
      if (!data.results.length && !data.hasMore) return null;

      return createGroup(
        `${name} exclusive matches`,
        data.results,
        request,
        data.page,
        data.hasMore,
      );
    }),
  ).then((groups) => groups.filter(Boolean));
}

async function fetchExclusiveConsoleBatch(
  request,
  startPage,
  targetCount = PAGE_SIZE,
  signal,
) {
  // RAWG's platform filter includes multi-platform games, so scan popular pages and
  // keep only titles whose complete platform list belongs to the selected family.
  const results = new Map();
  const selectedEsrbRatings = getRequestedEsrbRatings(request);
  let page = startPage;
  let pagesScanned = 0;
  let hasMore = true;

  while (
    pagesScanned < MAX_EXCLUSIVE_SCAN_PAGES &&
    results.size < targetCount
  ) {
    const data = await rawgFetch("/games", {
      ...request.params,
      page,
      page_size: RAWG_PAGE_SIZE,
    }, signal);

    for (const game of data.results || []) {
      if (results.size >= targetCount) break;
      if (!matchesSelectedEsrbRating(game, selectedEsrbRatings)) continue;
      const isAdultOnly = isAdultsOnlyGame(game);
      if (isAdultOnly && !request.includeAdultOnlyGames) continue;
      if (!isAdultOnly && hasExplicitAdultContentHints(game)) continue;
      if (!isGameExclusiveToPlatforms(game, request.exclusivePlatformIds)) continue;
      results.set(String(game.id), game);
    }

    pagesScanned += 1;
    hasMore = Boolean(data.next);
    if (!hasMore) break;
    page += 1;
  }

  return {
    results: [...results.values()],
    page: page - (hasMore ? 1 : 0),
    hasMore,
  };
}

export async function fetchPopularConsoleExclusives(platformIds) {
  // The console modal uses the same exclusivity rule but only needs its five featured games.
  const allowedPlatformIds = [...new Set(platformIds.map(Number))]
    .filter(Number.isInteger);
  if (!allowedPlatformIds.length) return [];

  const request = {
    params: {
      platforms: allowedPlatformIds.join(","),
      exclude_additions: true,
      ordering: "-added",
    },
    exclusivePlatformIds: allowedPlatformIds,
    includeAdultOnlyGames: false,
  };
  const data = await fetchExclusiveConsoleBatch(request, 1, 5);
  return data.results.map(formatGame);
}

export async function fetchGameSeriesResults(gameId, gameName) {
  // The RAWG series endpoint can include loosely related titles, so validate the name too.
  const data = await rawgFetch(
    `/games/${encodeURIComponent(gameId)}/game-series`,
    { page_size: 40, ordering: "-added" },
  );
  const gameTitleTokens = getSeriesTitleTokens(gameName);
  return (data.results || [])
    .filter(
      (game) =>
        String(game.id) !== String(gameId) &&
        isLikelySameGameSeries(gameTitleTokens, game.name),
    )
    .sort((a, b) => (b.added || 0) - (a.added || 0))
    .map(formatGame);
}

// Find each entered title in RAWG, then rank games with its most informative tags.
// Similar-title discovery builds a profile from the selected game's metadata.
async function fetchSimilarTitles(searchData, signal) {
  const titles = (Array.isArray(searchData.query)
    ? searchData.query
    : [searchData.query]
  )
    .filter(Boolean)
    .map((selection) =>
      typeof selection === "string"
        ? { name: selection.trim() }
        : selection,
    )
    .filter((selection) => selection.name || selection.title);

  const groups = await Promise.all(
    titles.map(async (selection) => {
      const title = (selection.name || selection.title).trim();
      let details;
      // A selected suggestion already has a RAWG ID; free text must be resolved by name.
      if (selection.type === "game" && selection.id) {
        details = await rawgFetch(`/games/${encodeURIComponent(selection.id)}`, {}, signal);
      } else {
        const search = await rawgFetch("/games", { search: title, page_size: 10 }, signal);
        const normalizeTitle = (value) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
        const normalizedTitle = normalizeTitle(title);
        const matchedGame =
          search.results?.find(
            (game) => normalizeTitle(game.name) === normalizedTitle,
          ) || search.results?.[0];
        if (!matchedGame) return null;
        details = await rawgFetch(`/games/${matchedGame.id}`, {}, signal);
      }

      const tags = (details.tags || [])
        .filter((tag) => {
          // RAWG may append numeric suffixes to duplicate slugs; check its display name too.
          const candidates = [
            tag.slug?.replace(/-\d+$/, ""),
            tag.name?.toLowerCase().replace(/\s+/g, "-"),
          ];
          return !candidates.some((candidate) =>
            NON_DESCRIPTIVE_TAGS.has(candidate),
          );
        })
        .map((tag) => ({
          id: tag.id,
          name: tag.name,
          slug: tag.slug,
          weight: Math.max(
            0.25,
            Math.min(
              2,
              Math.log10(
                SIMILARITY_TAG_WEIGHT_BASE / Math.max(tag.games_count || 1, 1),
              ),
            ),
          ),
        }))
        .sort((a, b) => b.weight - a.weight);
      const genres = (details.genres || []).map((genre) => genre.id);

      // Tags give more specific candidates than broad genres, so use genres only as a fallback.
      const tagQueries = tags
        .slice(0, 5)
        .map((tag) => ({
          tags: String(tag.id),
          exclude_additions: true,
          ordering: "-rating",
        }));
      const candidateQueries = tagQueries.length
        ? tagQueries
        : details.genres.map((genre) => ({
            genres: genre.slug,
            exclude_additions: true,
            ordering: "-rating",
          }));
      const selectedAgeRatings =
        searchData.ageRatings || searchData.ageRating || [];
      const includeAdultOnlyGames = Boolean(searchData.includeAdultOnlyGames);
      const selectedEsrbRatings = getSelectedEsrbRatings(
        selectedAgeRatings,
      );
      const filteredCandidateQueries = candidateQueries.map((params) => ({
        ...params,
        ...(selectedEsrbRatings.length
          ? { esrb_rating: selectedEsrbRatings.join(",") }
          : {}),
      }));

      const request = {
        queries: filteredCandidateQueries,
        selectedEsrbRatings,
        pageSize: 20,
        similarity: { gameId: details.id, tags, genres },
        includeAdultOnlyGames,
      };
      if (!candidateQueries.length) {
        const group = createGroup(
          `Similar to: ${details.name}`,
          [],
          request,
          1,
          false,
        );
        // Keep the selected game separate from recommendations for the source-item card.
        group.sourceItem = formatGame(details);
        return group;
      }

      const data = await fetchGamePage(request, 1, signal);
      const relatedGames = (data.results || []).filter(
        (game) => String(game.id) !== String(details.id),
      );
      const group = createGroup(
        `Similar to: ${details.name}`,
        relatedGames,
        data.request,
        1,
        Boolean(data.next),
      );
      group.sourceItem = formatGame(details);
      return group;
    }),
  );
  return groups.filter(Boolean);
}

// Route the form's Similar Title choice to recommendations; other game searches use filters.
async function withGameSearchSignal(signal, run) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  try {
    return await run(controller.signal);
  } finally {
    controller.abort();
    signal?.removeEventListener("abort", abort);
  }
}

export async function fetchGameResults(searchData, { signal } = {}) {
  return withGameSearchSignal(signal, async (searchSignal) => {
    if (searchData.subcategory === "consoles") {
      return await fetchConsoleResults(searchData, searchSignal);
    }
    if (
      searchData.subcategory === "titles" &&
      searchData.subfield === "Similar Title"
    ) {
      return await fetchSimilarTitles(searchData, searchSignal);
    }
    return await fetchSearchResults(searchData, searchSignal);
  });
}

// Fetch the next RAWG page using the request and page saved on the result group.
export async function fetchMoreGameResults(group, { signal } = {}) {
  return withGameSearchSignal(signal, async (searchSignal) => {
    if (group.request.exclusivePlatformIds) {
      const data = await fetchExclusiveConsoleBatch(
        group.request, group.page + 1, PAGE_SIZE, searchSignal,
      );
      return {
        items: data.results.map(formatGame),
        page: data.page,
        hasMore: data.hasMore,
      };
    }

    const page = group.page + 1;
    const data = await fetchGamePage(group.request, page, searchSignal);
    return {
      items: (data.results || []).map(formatGame),
      page,
      hasMore: Boolean(data.next),
      request: data.request,
    };
  });
}
