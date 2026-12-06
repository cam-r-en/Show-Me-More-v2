import { createRequestQueue, fetchWithTimeout } from "../../requestQueue.js";
import { cachedCatalogValue } from "../../catalogCache.js";
import { authorsWithImages } from "./authorImages.js";

const queue = createRequestQueue({ maxConcurrent: 1, intervalMs: 2000 });
let rateLimitedUntil = 0;
const PAGE_SIZE = 25;
const MEDIA_FIELDS = `
  id type format title { english romaji native } synonyms
  coverImage { large } siteUrl genres popularity isAdult countryOfOrigin
`;
const STAFF_FIELDS = `id name { full native alternative } image { large } siteUrl`;
const isAuthorRole = (role) => /story|art|original creator|author/i.test(role || "") && !/assistant/i.test(role || "");
const GENRES = { "Science fiction": "Sci-Fi" };

function validAniListCache(data, query) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return false;
  const aliases = [...query.matchAll(/\b(p\d+):\s*Page\b/g)].map((match) => match[1]);
  if (aliases.length) {
    return aliases.every((key) => Array.isArray(data[key]?.media) || Array.isArray(data[key]?.staff));
  }
  if (/\bPage\s*\(/.test(query)) {
    const page = data.Page;
    if (!Array.isArray(page?.media) && !Array.isArray(page?.staff)) return false;
    if (query.includes("pageInfo") && !page.pageInfo) return false;
    if (query.includes("relations") && page.media?.some((item) => !Array.isArray(item?.relations?.edges))) return false;
    return true;
  }
  if (/\bStaff\s*\(/.test(query)) {
    return Array.isArray(data.Staff?.staffMedia?.edges) &&
      (!query.includes("pageInfo") || !!data.Staff.staffMedia.pageInfo);
  }
  if (/\bMedia\s*\(/.test(query)) {
    return Array.isArray(data.Media?.relations?.edges) &&
      Array.isArray(data.Media?.recommendations?.nodes);
  }
  return false;
}

// AniList requests are queued and paused when the provider rate-limits them.
async function queryAniList(query, variables, signal) {
  return cachedCatalogValue(`anilist:${JSON.stringify({ query, variables })}`, () => queue(async () => {
    if (Date.now() < rateLimitedUntil) throw new Error("AniList request failed (HTTP 429); please wait before retrying.");
    const response = await fetchWithTimeout("https://graphql.anilist.co", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ query, variables }),
      signal,
    });
    if (response.status === 429) {
      const retryAfter = Number(response.headers?.get("retry-after"));
      const reset = Number(response.headers?.get("x-ratelimit-reset")) * 1000;
      rateLimitedUntil = reset > Date.now() ? reset : Date.now() + (retryAfter > 0 ? retryAfter * 1000 : 60000);
    }
    if (!response.ok) throw new Error(`AniList request failed (HTTP ${response.status})`);
    const data = await response.json();
    if (data.errors?.length) throw new Error(`AniList: ${data.errors.map((error) => error.message).join("; ")}`);
    if (!data.data) throw new Error("AniList returned an invalid response");
    return data.data;
  }, signal), {
    signal,
    validate: (data) => validAniListCache(data, query),
  });
}

const normalize = (value) => String(value || "").normalize("NFKD")
  .replace(/\p{M}/gu, "").toLowerCase().replace(/ou|oo/g, "o").replace(/[^\p{L}\p{N}]/gu, "");
const nameParts = (value) => String(value || "").normalize("NFKD").replace(/\p{M}/gu, "")
  .toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(normalize).sort().join(" ");
const samePersonName = (left, right) => normalize(left) === normalize(right) || nameParts(left) === nameParts(right);
const mediaNames = (media) => [media.title?.english, media.title?.romaji, media.title?.native, ...(media.synonyms || [])].filter(Boolean);
const staffNames = (staff) => [staff.name?.full, staff.name?.native, ...(staff.name?.alternative || [])].filter(Boolean);

// Normalize AniList manga and staff records into the shared book-card shape.
function formatManga(media) {
  const title = media.title?.english || media.title?.romaji || media.title?.native;
  return {
    id: `anilist:media:${media.id}`,
    mangaId: media.id,
    provider: "anilist",
    type: "book",
    bookType: "manga",
    title,
    name: title,
    imageUrl: media.coverImage?.large || "",
    externalUrl: media.siteUrl || `https://anilist.co/manga/${media.id}`,
    genres: media.genres || [],
    subjects: media.genres || [],
  };
}

function formatStaff(staff) {
  const name = staff.name?.full || staff.name?.native || staff.name?.alternative?.[0] || "";
  return {
    id: `anilist:staff:${staff.id}`,
    authorKey: `anilist:staff:${staff.id}`,
    staffId: staff.id,
    provider: "anilist",
    type: "book-author",
    bookType: "manga",
    shelf: "authors",
    name,
    title: name,
    subtitle: staff.name?.native || "",
    imageUrl: staff.image?.large || "",
    externalUrl: staff.siteUrl || `https://anilist.co/staff/${staff.id}`,
  };
}

const validManga = (media) => media?.id && media.type === "MANGA" &&
  ["MANGA", "ONE_SHOT"].includes(media.format) && media.countryOfOrigin === "JP" && !media.isAdult;

export async function fetchFeaturedManga({ signal } = {}) {
  const data = await queryAniList(`query {
    Page(perPage: 50) {
      media(type: MANGA, format: MANGA, status: FINISHED, countryOfOrigin: JP, isAdult: false, sort: POPULARITY_DESC) {
        ${MEDIA_FIELDS}
        status
        relations { edges { relationType node { type status } } }
      }
    }
  }`, {}, signal);
  if (!Array.isArray(data.Page?.media)) throw new Error("AniList returned invalid featured manga");
  if (data.Page.media.some((media) => !Array.isArray(media?.relations?.edges))) {
    throw new Error("AniList returned invalid featured manga relationships");
  }
  return data.Page.media.filter((media) =>
    validManga(media) && media.format === "MANGA" && media.status === "FINISHED" &&
    media.coverImage?.large && mediaNames(media).length &&
    !media.relations.edges.some((edge) =>
      edge.relationType === "SEQUEL" && (!edge.node || (edge.node.type === "MANGA" && edge.node.status !== "FINISHED"))),
  ).slice(0, 10).map(formatManga);
}

function chooseMedia(media, name) {
  const target = normalize(name);
  return media.filter(validManga).filter((entry) => mediaNames(entry).some((title) => normalize(title).includes(target)))
    .sort((a, b) => {
      const score = (entry) => Math.max(...mediaNames(entry).map((title) =>
        normalize(title) === target ? 2 : normalize(title).startsWith(target) ? 1 : 0));
      return score(b) - score(a) || (b.popularity || 0) - (a.popularity || 0);
    })[0];
}

// Batch author searches, then verify identities against their alternate names.
async function searchStaffBatch(terms, signal) {
  const variables = Object.fromEntries(terms.map((term, index) => [`term${index}`, term]));
  const definitions = terms.map((_, index) => `$term${index}: String`).join(", ");
  const fields = terms.map((_, index) => `p${index}: Page(perPage: 25) { staff(search: $term${index}) { ${STAFF_FIELDS} } }`).join("\n");
  const data = await queryAniList(`query (${definitions}) { ${fields} }`, variables, signal);
  return terms.map((_, index) => {
    if (!Array.isArray(data[`p${index}`]?.staff)) throw new Error("AniList returned an invalid author search");
    return data[`p${index}`].staff;
  });
}

async function findMangaAuthorsBatch(names, signal, limit = 6) {
  if (!names.length) return [];
  const filterMatches = (entries, name) => entries.filter((entry) => staffNames(entry).some((candidate) => samePersonName(candidate, name)));
  const results = (await searchStaffBatch(names, signal)).map((entries, index) => filterMatches(entries, names[index]));
  const missing = names.flatMap((name, index) => !results[index].length && name.trim().split(/\s+/).length > 1 ? [index] : []);
  if (missing.length) {
    const fallbacks = await searchStaffBatch(missing.map((index) => names[index].trim().split(/\s+/).at(-1)), signal);
    missing.forEach((index, fallbackIndex) => { results[index] = filterMatches(fallbacks[fallbackIndex], names[index]); });
  }
  return results.map((matches) => matches.slice(0, limit).map(formatStaff));
}

export async function findMangaAuthors(name, { signal, limit = 6 } = {}) {
  const [matches] = await findMangaAuthorsBatch([name], signal, limit);
  return matches;
}

export async function fetchMangaSuggestions(kind, query, { signal } = {}) {
  if (kind === "author") {
    const [staff] = await searchStaffBatch([query], signal);
    return authorsWithImages(staff.filter((entry) => entry.id && staffNames(entry).length).map(formatStaff), { signal, limit: 8 });
  }
  if (kind !== "title") throw new Error("Choose a valid manga suggestion type.");

  const words = query.trim().split(/\s+/);
  const byParts = query.trim().split(/\s+by\s+/i);
  const terms = byParts.length === 2 && byParts.every(Boolean)
    ? [byParts[0]]
    : [query, ...[1, 2, 3].filter((count) => words.length > count).map((count) => words.slice(0, -count).join(" "))];
  const uniqueTerms = [...new Set(terms)];
  const definitions = uniqueTerms.map((_, index) => `$term${index}: String`).join(", ");
  const fields = uniqueTerms.map((_, index) => `p${index}: Page(perPage: 10) {
    media(type: MANGA, format_in: [MANGA, ONE_SHOT], countryOfOrigin: JP, isAdult: false, search: $term${index}, sort: SEARCH_MATCH) {
      ${MEDIA_FIELDS} staff(perPage: 10, sort: RELEVANCE) { edges { role node { ${STAFF_FIELDS} } } }
    }
  }`).join("\n");
  const variables = Object.fromEntries(uniqueTerms.map((term, index) => [`term${index}`, term]));
  const data = await queryAniList(`query (${definitions}) { ${fields} }`, variables, signal);
  const tokens = query.split(/\s+/).filter((word) => word.toLowerCase() !== "by").map(normalize).filter(Boolean);
  const seen = new Set();
  const matches = uniqueTerms.flatMap((_, index) => {
    if (!Array.isArray(data[`p${index}`]?.media)) throw new Error("AniList returned an invalid manga search");
    return data[`p${index}`].media;
  }).filter((media) => {
    if (!validManga(media) || !mediaNames(media).length || seen.has(media.id)) return false;
    const authors = (media.staff?.edges || []).filter((edge) => isAuthorRole(edge.role)).flatMap((edge) => staffNames(edge.node || {}));
    const text = normalize([...mediaNames(media), ...authors].join(" "));
    if (!tokens.every((token) => text.includes(token))) return false;
    seen.add(media.id);
    return true;
  });
  return matches.slice(0, 10).map((media) => {
    const author = (media.staff?.edges || []).filter((edge) => isAuthorRole(edge.role))
      .map((edge) => edge.node?.name?.full).filter(Boolean).slice(0, 3).join(", ");
    return { ...formatManga(media), author, subtitle: author };
  });
}

async function searchManga(name, signal) {
  const data = await queryAniList(`query ($search: String) {
    Page(perPage: 20) { media(type: MANGA, format: MANGA, countryOfOrigin: JP, isAdult: false, search: $search) { ${MEDIA_FIELDS} } }
  }`, { search: name }, signal);
  if (!Array.isArray(data.Page?.media)) throw new Error("AniList returned an invalid manga search");
  const match = chooseMedia(data.Page.media, name);
  return match ? formatManga(match) : null;
}

function date(value) {
  if (!value?.year) return "";
  return [value.year, value.month && String(value.month).padStart(2, "0"), value.day && String(value.day).padStart(2, "0")].filter(Boolean).join("-");
}

function descriptionText(value) {
  return String(value || "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/__|\*\*|~~/g, "");
}

// Full-card details and related manga.
export async function fetchMangaAuthorDetails(author, { signal } = {}) {
  const data = await queryAniList(`query ($id: Int) {
    Staff(id: $id) { ${STAFF_FIELDS} description(asHtml: false)
      dateOfBirth { year month day } dateOfDeath { year month day }
      staffMedia(type: MANGA, perPage: 30, sort: POPULARITY_DESC) {
        edges { staffRole node { ${MEDIA_FIELDS} } }
      }
    }
  }`, { id: author.staffId }, signal);
  const staff = data.Staff;
  if (!staff?.staffMedia?.edges) throw new Error("AniList returned invalid author details");
  return {
    bookAuthorInfo: {
      birthDate: date(staff.dateOfBirth),
      deathDate: date(staff.dateOfDeath),
      personalName: staff.name.native || "",
      bio: descriptionText(staff.description),
    },
    bookAuthorWorks: staff.staffMedia.edges.filter((edge) => isAuthorRole(edge.staffRole) && validManga(edge.node)).slice(0, 8).map((edge) => formatManga(edge.node)),
    bookDetailErrors: [],
  };
}

async function getMediaDetails(id, page, signal) {
  const data = await queryAniList(`query ($id: Int, $page: Int) {
    Media(id: $id, type: MANGA) {
      ${MEDIA_FIELDS} description(asHtml: false) chapters volumes status
      startDate { year month day }
      staff(perPage: 10, sort: RELEVANCE) { edges { role node { ${STAFF_FIELDS} } } }
      relations { edges { relationType node { ${MEDIA_FIELDS} } } }
      recommendations(page: $page, perPage: 25, sort: RATING_DESC) {
        pageInfo { hasNextPage } nodes { mediaRecommendation { ${MEDIA_FIELDS} } }
      }
    }
  }`, { id, page }, signal);
  if (!data.Media?.relations?.edges || !data.Media?.recommendations?.nodes) throw new Error("AniList returned invalid manga details");
  return data.Media;
}

const isSameTitleFamily = (candidate, sourceNames) => mediaNames(candidate).some((name) =>
  sourceNames.some((source) => {
    const base = normalize(source);
    return base.length >= 5 && normalize(name).startsWith(base);
  }));

function relatedManga(media) {
  return media.relations.edges
    .filter((edge) => ["SEQUEL", "PREQUEL", "SIDE_STORY", "SPIN_OFF", "ALTERNATIVE", "SUMMARY"].includes(edge.relationType))
    .map((edge) => edge.node).filter(validManga);
}

function recommendations(media, excludedIds, sourceNames) {
  return media.recommendations.nodes.map((node) => node.mediaRecommendation)
    .filter((entry) => validManga(entry) && !excludedIds.includes(entry.id) && !isSameTitleFamily(entry, sourceNames))
    .map(formatManga);
}

export async function fetchMangaDetails(item, { signal } = {}) {
  const media = await getMediaDetails(item.mangaId, 1, signal);
  const authors = media.staff.edges.filter((edge) => isAuthorRole(edge.role) && edge.node?.name?.full)
    .slice(0, 6).map((edge) => formatStaff(edge.node));
  return {
    bookDescription: descriptionText(media.description),
    bookAuthors: authors,
    bookSeries: { name: "", books: relatedManga(media).slice(0, 8).map(formatManga) },
    mangaDetails: { releaseDate: date(media.startDate), volumes: media.volumes, chapters: media.chapters, status: media.status },
    bookDetailErrors: [],
  };
}

// Paged discovery by author, genre, or a selected manga.
async function authorPage(author, page, signal) {
  const data = await queryAniList(`query ($id: Int, $page: Int) {
    Staff(id: $id) { staffMedia(type: MANGA, page: $page, perPage: ${PAGE_SIZE}, sort: POPULARITY_DESC) {
      pageInfo { hasNextPage } edges { staffRole node { ${MEDIA_FIELDS} } }
    } }
  }`, { id: author.staffId, page }, signal);
  const results = data.Staff?.staffMedia;
  if (!results?.edges || !results.pageInfo) throw new Error("AniList returned invalid author works");
  return { items: results.edges.filter((edge) => isAuthorRole(edge.staffRole) && validManga(edge.node)).map((edge) => formatManga(edge.node)), hasMore: results.pageInfo.hasNextPage };
}

async function genrePage(genre, page, signal) {
  const isHistorical = genre === "Historical fiction";
  const data = await queryAniList(`query ($term: String, $page: Int) {
    Page(page: $page, perPage: ${PAGE_SIZE}) {
      pageInfo { hasNextPage }
      media(type: MANGA, format_in: [MANGA, ONE_SHOT], countryOfOrigin: JP, isAdult: false,
        ${isHistorical ? "tag: $term" : "genre: $term"}, sort: POPULARITY_DESC) { ${MEDIA_FIELDS} }
    }
  }`, { term: isHistorical ? "Historical" : GENRES[genre] || genre, page }, signal);
  if (!Array.isArray(data.Page?.media) || !data.Page.pageInfo) throw new Error("AniList returned invalid manga results");
  return { items: data.Page.media.filter(validManga).map(formatManga), hasMore: data.Page.pageInfo.hasNextPage };
}

async function similarityPage(request, page, signal) {
  const media = await getMediaDetails(request.mangaId, page, signal);
  return {
    items: recommendations(media, request.excludeIds, request.sourceNames),
    hasMore: media.recommendations.pageInfo?.hasNextPage || false,
  };
}

export async function fetchMangaResults(searchData, { signal } = {}) {
  const { genres = [], authors = [], query = [], series = [] } = searchData;
  const seeds = [...query, ...series];
  if (seeds.length) return Promise.all(seeds.map(async (seed) => {
    const name = typeof seed === "string" ? seed : seed.title || seed.name;
    let source = typeof seed === "object" && seed.mangaId ? seed : await searchManga(name, signal);
    if (!source && typeof seed === "string") {
      [source] = await fetchMangaSuggestions("title", name, { signal });
    }
    if (!source) return { subgenreName: name, items: [], hasMore: false, emptyMessage: `AniList could not find "${name}". Try another title or spelling.` };
    const media = await getMediaDetails(source.mangaId, 1, signal);
    const related = relatedManga(media);
    const request = { provider: "anilist", kind: "similar", mangaId: source.mangaId, excludeIds: [source.mangaId, ...related.map((entry) => entry.id)], sourceNames: mediaNames(media) };
    return {
      subgenreName: name,
      sourceItems: [formatManga(media), ...related.slice(0, 5).map(formatManga)],
      sourceNote: "The selected manga and up to five related series from AniList; related entries may be incomplete.",
      recommendationLabel: "Recommended manga",
      emptyMessage: "AniList has no other recommendations for this manga.",
      items: recommendations(media, request.excludeIds, request.sourceNames),
      page: 1,
      hasMore: media.recommendations.pageInfo?.hasNextPage || false,
      request,
    };
  }));
  if (authors.length) {
    const unresolved = authors.filter((selected) => typeof selected === "string" || !selected.staffId);
    const resolved = await findMangaAuthorsBatch(unresolved.map((selected) => typeof selected === "string" ? selected : selected.name), signal, 25);
    let unresolvedIndex = 0;
    return Promise.all(authors.map(async (selected) => {
    const name = typeof selected === "string" ? selected : selected.name;
    const candidates = typeof selected === "object" && selected.staffId ? [selected] : resolved[unresolvedIndex++];
    const matches = await authorsWithImages(candidates, { signal });
    if (!matches.length) return { subgenreName: name, items: [], hasMore: false, emptyMessage: candidates.length
      ? `No matching author for "${name}" has a loadable photo.`
      : `AniList could not find an author match for "${name}". Try another spelling.` };
    const pages = await Promise.all(matches.map((author) => authorPage(author, 1, signal)));
    const seen = new Set();
    const items = pages.flatMap((page) => page.items).filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
    return {
      subgenreName: name, sourceItems: matches,
      sourceNote: matches.length > 1 ? "Multiple author records match this name." : "",
      recommendationLabel: "Manga by these authors",
      items, page: 1, hasMore: pages.some((page) => page.hasMore),
      request: { provider: "anilist", kind: "authors", authors: matches },
    };
    }));
  }
  if (!genres.length) throw new Error("Choose a genre or author for your manga search.");
  return Promise.all(genres.map(async (genre) => ({
    subgenreName: genre, page: 1,
    request: { provider: "anilist", kind: "genre", genre },
    ...(await genrePage(genre, 1, signal)),
  })));
}

export async function fetchMoreMangaResults(group, { signal } = {}) {
  const request = group.request;
  const page = group.page + 1;
  let result;
  if (request.kind === "genre") result = await genrePage(request.genre, page, signal);
  else if (request.kind === "similar") result = await similarityPage(request, page, signal);
  else if (request.kind === "authors") {
    const pages = await Promise.all(request.authors.map((author) => authorPage(author, page, signal)));
    result = { items: pages.flatMap((entry) => entry.items), hasMore: pages.some((entry) => entry.hasMore) };
  } else throw new Error("Manga search cannot be continued.");
  return { ...result, page, request };
}

// Home shelf artwork and series previews.
export async function fetchMangaHomeImages(field, names, { signal } = {}) {
  const variables = Object.fromEntries(names.map((name, index) => [`term${index}`, field === "authors" ? name.trim().split(/\s+/).at(-1) : GENRES[name] || (name === "Historical fiction" ? "Historical" : name)]));
  const definitions = names.map((_, index) => `$term${index}: String`).join(", ");
  const fields = names.map((name, index) => {
    if (field === "authors") return `p${index}: Page(perPage: 25) { staff(search: $term${index}) { ${STAFF_FIELDS} } }`;
    const filter = field === "series" ? `search: $term${index}` : `${name === "Historical fiction" ? "tag" : "genre"}: $term${index}`;
    return `p${index}: Page(perPage: 10) { media(type: MANGA, format: MANGA, countryOfOrigin: JP, isAdult: false, ${filter}, sort: POPULARITY_DESC) { ${MEDIA_FIELDS} } }`;
  }).join("\n");
  const data = await queryAniList(`query (${definitions}) { ${fields} }`, variables, signal);
  return Object.fromEntries(await Promise.all(names.map(async (name, index) => {
    const page = data[`p${index}`];
    if (field === "authors") {
      if (!Array.isArray(page?.staff)) throw new Error("AniList returned invalid author previews");
      const candidates = page.staff
        .filter((entry) => staffNames(entry).some((candidate) => samePersonName(candidate, name)))
        .map(formatStaff);
      const [author] = await authorsWithImages(candidates, { signal, limit: 1 });
      return [name, author || null];
    }

    if (!Array.isArray(page?.media)) throw new Error("AniList returned invalid manga previews");
    const media = field === "series" ? chooseMedia(page.media, name) : page.media.find(validManga);
    return [name, media?.coverImage?.large || ""];
  })));
}

export async function fetchMangaSeriesPreview(name, { signal } = {}) {
  const source = await searchManga(name, signal);
  if (!source) return [];
  const media = await getMediaDetails(source.mangaId, 1, signal);
  return [formatManga(media), ...relatedManga(media).slice(0, 5).map(formatManga)];
}
