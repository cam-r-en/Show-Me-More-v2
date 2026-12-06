import {
  isGameExclusiveToPlatforms,
  PLATFORM_IDS,
} from "./platformIds.js";
import { createRequestQueue, fetchWithTimeout } from "../../requestQueue.js";
import { cachedCatalogValue } from "../../catalogCache.js";

// Reuse the local placeholder when IGDB has no background artwork for a game.
export const FALLBACK_GAME_IMAGE = `${import.meta.env.BASE_URL}imgs/Default%20%5BGames%5D.png`;

const IGDB_WORKER_URL = import.meta.env.VITE_IGDB_WORKER_URL;
const PAGE_SIZE = 30;
const queueIgdbRequest = createRequestQueue({ maxConcurrent: 2, intervalMs: 250 });
let igdbUnavailableUntil = 0;
// IGDB often omits age ratings, so explicit-content title/tag hints supplement the rating check.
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

// IGDB filters use slugs and numeric platform IDs instead of the form labels.
const GENRE_SLUGS = {
  rpg: "role-playing-games-rpg",
};

const IGDB_PAGE_SIZE = 40;
// Keep console-exclusive discovery responsive by limiting how many popular IGDB pages we scan.
const MAX_EXCLUSIVE_SCAN_PAGES = 20;
// Ignore sequel numbers and generic title words when checking whether IGDB series results fit.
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

// Convert the age-rating labels shown in the form to IGDB's ESRB slugs.
const ESRB_SLUGS = {
  "e everyone": "everyone",
  "e10 everyone 10": "everyone-10-plus",
  "t teen": "teen",
  "m mature": "mature",
};

const DEVELOPER_ALIASES = {
  ea: "Electronic Arts",
};

// "Any" is a form choice, not a filter IGDB should receive.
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

// Require a meaningful title overlap so broad IGDB series endpoints do not mix franchises.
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

// IGDB exposes this rating in a nested object, while formatted items use a flat field.
export function isAdultsOnlyGame(game) {
  const esrbName =
    game.esrb_rating?.slug ||
    game.esrb_rating?.name ||
    game.esrbRating ||
    "";
  return normalizeForComparison(esrbName).includes("adultsonly");
}

// IGDB often has no ESRB rating for explicit games, so also check titles and content tags.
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

// Most form genre names already match IGDB slugs; RPG is the exception.
function toSlug(value) {
  const normalized = value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return GENRE_SLUGS[normalized] || normalized;
}

// Keep IGDB results in the shared item shape used by cards and the detail modal.
function formatGame(game) {
  return {
    id: String(game.id),
    type: "game",
    slug: game.slug,
    title: game.name,
    name: game.name,
    subtitle: game.rating ? `IGDB rating: ${game.rating}/5` : "No Rating",
    genres: game.genres?.map((genre) => genre.name) || [],
    platforms: game.platforms?.map((platform) => platform.platform.name).join(", ") || null,
    imageUrl: game.background_image || FALLBACK_GAME_IMAGE,
    externalUrl: game.url || `https://www.igdb.com/games/${game.slug}`,
    released: game.released || null,
    rating: game.rating ? `${game.rating}/5` : null,
    esrbRating: game.esrb_rating?.name || null,
    developers: game.developers?.map((developer) => developer.name).join(", ") || null,
    ratingCount: game.rating_count || 0,
  };
}

export async function fetchGameSuggestions(query) {
  // Use IGDB for suggestions, but only keep names that actually contain the typed text.
  const data = await igdbFetch("/games", { search: query, page_size: 40 });
  const normalizedQuery = normalizeForComparison(query);
  return (data.results || [])
    .filter((game) =>
      normalizeForComparison(game.name).includes(normalizedQuery),
    )
    .slice(0, 8)
    .map(formatGame);
}

function isValidIgdbResponse(path, data) {
  if (!data || typeof data !== "object" || Array.isArray(data) || data.error) return false;
  return path === "/games" || path === "/developers" || path === "/publishers" || path.endsWith("/game-series")
    ? Array.isArray(data.results)
    : typeof data.name === "string";
}

// Centralize Worker configuration, query-string construction, and HTTP errors.
export async function igdbFetch(path, params = {}, signal) {
  if (!IGDB_WORKER_URL) {
    throw new Error("Missing IGDB Worker URL.");
  }

  const searchParams = new URLSearchParams();
  Object.entries(params).forEach(([name, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      searchParams.set(name, String(value));
    }
  });

  const cacheParams = new URLSearchParams(searchParams);
  cacheParams.sort();
  return cachedCatalogValue(`igdb:${path}?${cacheParams}`, () => queueIgdbRequest(async () => {
    if (Date.now() < igdbUnavailableUntil) {
      throw new Error("IGDB API error: 429. Please wait before trying again.");
    }
    let response;
    try {
      response = await fetchWithTimeout(`${IGDB_WORKER_URL.replace(/\/+$/, "")}${path}?${searchParams}`, {
        signal,
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      console.warn("IGDB network request failed:", error);
      throw new Error(`IGDB network error: ${error.message}`);
    }
    if (response.status === 429) {
      const retryAfter = response.headers?.get("Retry-After");
      const seconds = Number(retryAfter);
      const retryAt = retryAfter && !Number.isFinite(seconds)
        ? Date.parse(retryAfter)
        : Date.now() + (Number.isFinite(seconds) ? seconds * 1000 : 0);
      igdbUnavailableUntil = Math.max(Date.now() + 30000, retryAt || 0);
    }
    if (response.status === 401) {
      throw new Error(
        "IGDB returned 401. The site administrator should check the Worker credentials.",
      );
    }
    if (!response.ok) {
      throw new Error(`IGDB API error: ${response.status} ${response.statusText}`);
    }
    try {
      const data = await response.json();
      if (!isValidIgdbResponse(path, data)) throw new Error("Invalid IGDB response.");
      return data;
    } catch (error) {
      if (signal?.aborted) throw error;
      console.warn("IGDB returned an invalid response:", error);
      throw new Error("IGDB returned an invalid response.");
    }
  }, signal), {
    signal,
    validate: (data) => isValidIgdbResponse(path, data),
  });
}

// A company can be listed as a developer, a publisher, or both in IGDB.
async function resolveCompanyIds(endpoint, companies, signal) {
  const resolved = await Promise.all(
    companies.map(async (company) => {
      const searchTerm = DEVELOPER_ALIASES[company.toLowerCase()] || company;
      const data = await igdbFetch(endpoint, {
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

// Convert the game-specific selections passed from the form into IGDB filters.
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

  // Expand a family label such as PlayStation into all its IGDB platform IDs.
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

  // IGDB uses the same company records for developers and publishers.
  const companyMatches = await resolveCompanyIds("/developers", selectedDevelopers, signal);
  const missing = selectedDevelopers.filter(
    (company, index) => !companyMatches[index].ids.length,
  );
  if (missing.length) {
    throw new Error(
      `IGDB could not find these developers or publishers: ${missing.join(", ")}`,
    );
  }

  const companyIds = [...new Set(companyMatches.flatMap((company) => company.ids))];
  const companyQueries = [];
  for (let index = 0; index < companyIds.length; index += 40) {
    companyQueries.push(companyIds.slice(index, index + 40).join(","));
  }
  const baseQueries = platformQueries.length
    ? platformQueries
    : [{}];
  return baseQueries.flatMap((platformParams) =>
    companyQueries.flatMap((companyIds) =>
      genreFilters.map((genre) => ({
        ...params,
        developers: companyIds,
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

// Fetch every query, merge unique IGDB games, then apply request-specific filters and ranking.
async function fetchGamePage(request, page, signal) {
  const queries = request.queries || [request.params];
  // Keep a separate cursor for each tag/genre query; their result sets end on different pages.
  const queryStates =
    request.queryStates ||
    queries.map((params) => ({ params, page, hasMore: true }));
  const responses = await Promise.all(
    queryStates.map((queryState) =>
      queryState.hasMore
        ? igdbFetch("/games", {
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
  if (request.similarIds) {
    const positions = new Map(request.similarIds.map((id, index) => [String(id), index]));
    results.sort((a, b) => positions.get(String(a.id)) - positions.get(String(b.id)));
  } else if (queries.length > 1) {
    results.sort((a, b) => (b.rating_count || 0) - (a.rating_count || 0));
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
  // IGDB's platform filter includes multi-platform games, so scan popular pages and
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
    const data = await igdbFetch("/games", {
      ...request.params,
      page,
      page_size: IGDB_PAGE_SIZE,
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
  // The IGDB series endpoint can include loosely related titles, so validate the name too.
  const data = await igdbFetch(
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
    .sort((a, b) => (b.rating_count || 0) - (a.rating_count || 0))
    .map(formatGame);
}

// Find each entered title and use IGDB's related-game recommendations.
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
      // A selected suggestion already has an IGDB ID; free text must be resolved by name.
      if (selection.type === "game" && selection.id) {
        details = await igdbFetch(`/games/${encodeURIComponent(selection.id)}`, {}, signal);
      } else {
        const search = await igdbFetch("/games", { search: title, page_size: 10 }, signal);
        const normalizeTitle = (value) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
        const normalizedTitle = normalizeTitle(title);
        const matchedGame =
          search.results?.find(
            (game) => normalizeTitle(game.name) === normalizedTitle,
          ) || search.results?.[0];
        if (!matchedGame) return null;
        details = await igdbFetch(`/games/${matchedGame.id}`, {}, signal);
      }

      const similarIds = (details.similar_games || []).filter(
        (id) => Number.isInteger(id) && String(id) !== String(details.id),
      );
      const selectedAgeRatings =
        searchData.ageRatings || searchData.ageRating || [];
      const includeAdultOnlyGames = Boolean(searchData.includeAdultOnlyGames);
      const selectedEsrbRatings = getSelectedEsrbRatings(
        selectedAgeRatings,
      );
      const candidateQueries = similarIds.length ? [{
        ids: similarIds.join(","),
        ...(selectedEsrbRatings.length
          ? { esrb_rating: [
              ...selectedEsrbRatings,
              ...(includeAdultOnlyGames ? ["adults-only"] : []),
            ].join(",") }
          : {}),
      }] : [];

      const request = {
        queries: candidateQueries,
        selectedEsrbRatings,
        pageSize: 20,
        similarIds,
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

// Fetch the next IGDB page using the request and page saved on the result group.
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
