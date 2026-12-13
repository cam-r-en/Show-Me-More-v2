import { BOOK_TYPES } from "../../books/bookOptions.js";
import { createRequestQueue, fetchWithTimeout } from "../../requestQueue.js";
import { cachedCatalogResponse, cachedPublicResponse } from "../../catalogCache.js";
import { authorsWithImages } from "./authorImages.js";
import { HOME_BOOK_AUTHORS, HOME_BOOK_SERIES_COVERS } from "../../home/homeBookData.js";
import { fetchFeaturedManga, fetchMangaHomeImages, fetchMangaResults, fetchMoreMangaResults, fetchMangaSuggestions } from "./mangaResults.js";

const PAGE_SIZE = 30;
const PREVIEW_SIZE = 6;
const queueOpenLibrary = createRequestQueue({ maxConcurrent: 1, intervalMs: 1000 });
const FIELDS = "key,title,author_name,first_publish_year,cover_i,subject";
const SUGGESTION_FIELDS = `${FIELDS},editions,editions.key,editions.title,editions.subtitle,editions.cover_i,editions.author_name,editions.publisher,editions.publish_year`;
const TYPE_FILTERS = {
  standard: 'NOT subject:("comics" OR "graphic novels" OR "manga")',
  comics: 'subject:("comics" OR "comic books" OR "graphic novels") AND NOT subject:"manga"',
  manga: 'subject:"manga"',
};

const quote = (value) => `"${String(value).replace(/[\\"]/g, "\\$&")}"`;
const groupFilter = (field, values) =>
  values.length ? `${field}:(${values.map(quote).join(" OR ")})` : "";

// Open Library searches share a paced queue with author and detail requests.
export async function searchBooks(q, page, signal, { limit = PAGE_SIZE, fields = FIELDS, sort } = {}) {
  const params = new URLSearchParams({ q, page: String(page), limit: String(limit), fields });
  if (sort) params.set("sort", sort);
  const response = await openLibraryFetch(`https://openlibrary.org/search.json?${params}`, signal);
  if (!response.ok) throw new Error(`Open Library search failed (HTTP ${response.status})`);
  const data = await response.json();
  if (!Array.isArray(data.docs) || typeof data.numFound !== "number") {
    throw new Error("Open Library returned an invalid search response");
  }
  return data;
}

export function openLibraryFetch(url, signal) {
  const path = new URL(url).pathname;
  return cachedCatalogResponse(url,
    () => queueOpenLibrary(() => fetchWithTimeout(url, { signal }), signal),
    {
      signal,
      validate: (data) => {
        if (!data || typeof data !== "object" || Array.isArray(data) || data.error) return false;
        if (path === "/search.json") return Array.isArray(data.docs) && typeof data.numFound === "number";
        if (path === "/search/authors.json") return Array.isArray(data.docs);
        if (path.endsWith("/editions.json") || path.endsWith("/seeds.json")) return Array.isArray(data.entries);
        return typeof data.key === "string";
      },
    },
  );
}

const normalizeName = (value) => String(value || "")
  .normalize("NFKD")
  .replace(/\p{M}/gu, "")
  .toLocaleLowerCase()
  .replace(/[^\p{L}\p{N}]/gu, "");

// Author identity, works, and home-page artwork.
export function formatAuthor(doc, bookType) {
  const key = String(doc.key || "").replace(/^\/authors\//, "");
  return {
    id: key,
    authorKey: key,
    type: "book-author",
    bookType,
    shelf: "authors",
    name: doc.name,
    title: doc.name,
    birthDate: doc.birth_date || "",
    workCount: doc.work_count || 0,
    subtitle: doc.birth_date ? `Born ${doc.birth_date}` : "",
    imageUrl: `https://covers.openlibrary.org/a/olid/${key}-L.jpg?default=false`,
    externalUrl: `https://openlibrary.org/authors/${key}`,
  };
}

export async function findBookAuthors(name, bookType, { signal, limit = PREVIEW_SIZE } = {}) {
  const params = new URLSearchParams({ q: name, limit: "30" });
  const response = await openLibraryFetch(`https://openlibrary.org/search/authors.json?${params}`, signal);
  if (!response.ok) throw new Error(`Open Library author search failed (HTTP ${response.status})`);
  const data = await response.json();
  if (!Array.isArray(data.docs)) throw new Error("Open Library returned an invalid author response");
  const normalized = normalizeName(name);
  const matches = data.docs.filter((doc) =>
    /^OL\d+A$/.test(String(doc.key || "").replace(/^\/authors\//, "")) &&
    [doc.name, ...(doc.alternate_names || [])].some((candidate) => normalizeName(candidate) === normalized),
  );
  const seen = new Set();
  return matches.filter((doc) => {
    const key = String(doc.key).replace(/^\/authors\//, "");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, limit).map((doc) => formatAuthor(doc, bookType));
}

export async function bookAuthorsWithImages(authors, { signal, limit = 6 } = {}) {
  const pictured = await authorsWithImages(authors, { signal, limit });
  if (pictured.length || !authors.length) return pictured;

  const author = [...authors].sort((a, b) => b.workCount - a.workCount)[0];
  if (!/^OL\d+A$/.test(author.authorKey || "")) return [];
  const response = await openLibraryFetch(`https://openlibrary.org/authors/${author.authorKey}.json`, signal);
  if (!response.ok) throw new Error(`Open Library author information failed (HTTP ${response.status})`);
  const record = await response.json();
  const wikidataId = record.remote_ids?.wikidata;
  if (!/^Q\d+$/.test(wikidataId || "")) return [];

  const title = encodeURIComponent(author.name.replace(/ /g, "_"));
  const summaryUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${title}`;
  const summaryResponse = await cachedPublicResponse(summaryUrl, () => fetchWithTimeout(summaryUrl, { signal }), signal);
  if (summaryResponse.status === 404) return [];
  if (!summaryResponse.ok) throw new Error(`Wikipedia author portrait failed (HTTP ${summaryResponse.status})`);
  const summary = await summaryResponse.json();
  if (summary.wikibase_item !== wikidataId || !summary.thumbnail?.source || !summary.originalimage?.source) return [];

  const originalUrl = new URL(summary.originalimage.source);
  const thumbnailUrl = new URL(summary.thumbnail.source);
  if (originalUrl.protocol !== "https:" || originalUrl.hostname !== "upload.wikimedia.org" ||
    thumbnailUrl.protocol !== "https:" || !["upload.wikimedia.org", "thumb.wikimedia.org"].includes(thumbnailUrl.hostname)) return [];
  const filename = decodeURIComponent(originalUrl.pathname.split("/").pop());
  const params = new URLSearchParams({
    action: "query", prop: "imageinfo", iiprop: "url|extmetadata",
    titles: `File:${filename}`, format: "json", origin: "*",
  });
  const creditUrl = `https://commons.wikimedia.org/w/api.php?${params}`;
  const creditResponse = await cachedPublicResponse(creditUrl, () => fetchWithTimeout(creditUrl, { signal }), signal);
  if (!creditResponse.ok) throw new Error(`Wikimedia portrait information failed (HTTP ${creditResponse.status})`);
  const creditData = await creditResponse.json();
  const imageInfo = Object.values(creditData.query?.pages || {})[0]?.imageinfo?.[0];
  const metadata = imageInfo?.extmetadata;
  const artist = new DOMParser().parseFromString(metadata?.Artist?.value || "", "text/html").body.textContent.trim();
  const license = metadata?.LicenseShortName?.value;
  const licenseUrl = metadata?.LicenseUrl?.value;
  const descriptionUrl = imageInfo?.descriptionurl;
  if (!artist || !license || !licenseUrl?.startsWith("https://") ||
    !descriptionUrl?.startsWith("https://commons.wikimedia.org/")) return [];
  return authorsWithImages([{
    ...author,
    wikidataId,
    imageUrl: summary.thumbnail.source,
    imageCredit: { artist, license, licenseUrl, descriptionUrl },
  }], { signal, limit });
}

export async function fetchBookAuthorWorks(author, { signal } = {}) {
  if (!/^OL\d+A$/.test(author.authorKey || "")) {
    throw new Error("Open Library author identity is missing.");
  }
  const data = await searchBooks(`author_key:${author.authorKey}`, 1, signal, { limit: 8 });
  return data.docs.filter((doc) => doc.key && doc.title).map((doc) => formatBook(doc, author.bookType));
}

export async function fetchBookHomeImages(bookType, field, names, { signal } = {}) {
  if (!BOOK_TYPES[bookType] || !["genres", "authors", "series"].includes(field)) {
    throw new Error("Invalid book home category.");
  }
  if (bookType === "manga") return fetchMangaHomeImages(field, names, { signal });
  const results = await Promise.allSettled(names.map(async (name) => {
    if (field === "authors") {
      const known = HOME_BOOK_AUTHORS[bookType]?.[name];
      if (known) {
        const [author] = await authorsWithImages([{
          ...formatAuthor({
            key: known.key,
            name,
            birth_date: known.birthDate,
            work_count: known.workCount,
          }, bookType),
        }], { signal, limit: 1 });
        if (author) return [name, author];
      }
      const matches = await findBookAuthors(name, bookType, { signal, limit: 30 });
      const [author] = await bookAuthorsWithImages(matches, { signal, limit: 1 });
      return [name, author || null];
    }
    const knownCover = field === "series" && HOME_BOOK_SERIES_COVERS[bookType]?.[name];
    if (knownCover) return [name, `https://covers.openlibrary.org/b/id/${knownCover}-L.jpg`];
    const query = field === "genres"
      ? buildFilterQuery(bookType, [name])
      : `title:${quote(name)}`;
    const data = await searchBooks(query, 1, signal, {
      limit: 10,
      fields: "key,title,cover_i",
    });
    const book = data.docs.find((doc) => doc.cover_i);
    return [name, book ? `https://covers.openlibrary.org/b/id/${book.cover_i}-L.jpg` : ""];
  }));
  if (signal?.aborted) throw new DOMException("Request cancelled.", "AbortError");
  const images = Object.fromEntries(results.filter((result) => result.status === "fulfilled").map((result) => result.value));
  const failures = results.flatMap((result, index) => result.status === "rejected" ? [`${names[index]}: ${result.reason.message}`] : []);
  if (failures.length) {
    const error = new Error(`Couldn't load some book previews: ${failures.join("; ")}`);
    error.partialImages = images;
    throw error;
  }
  return images;
}

export function formatBook(doc, bookType) {
  const author = (doc.author_name || []).join(", ");
  return {
    id: doc.key,
    type: "book",
    bookType,
    title: doc.title,
    name: doc.title,
    author,
    subtitle: author,
    year: doc.first_publish_year,
    subjects: doc.subject || [],
    genres: (doc.subject || []).slice(0, 8),
    imageUrl: doc.cover_i ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg` : "",
    externalUrl: doc.key ? `https://openlibrary.org${doc.key}` : "",
  };
}

const suggestionTokens = (value) => String(value).normalize("NFKD").replace(/\p{M}/gu, "")
  .toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

function formatBookSuggestion(doc, bookType) {
  const edition = doc.editions?.docs?.[0];
  if (!edition || !/^\/books\/OL\d+M$/.test(edition.key || "")) return formatBook(doc, bookType);
  const title = edition.title || doc.title;
  const fullTitle = edition.subtitle && !normalizeName(title).includes(normalizeName(edition.subtitle))
    ? `${title}: ${edition.subtitle}` : title;
  const book = formatBook({
    ...doc,
    title: fullTitle,
    author_name: edition.author_name?.length ? edition.author_name : doc.author_name,
    first_publish_year: edition.publish_year?.[0] || doc.first_publish_year,
    cover_i: edition.cover_i,
  }, bookType);
  return {
    ...book,
    editionKey: edition.key,
    imageUrl: edition.cover_i
      ? book.imageUrl
      : `https://covers.openlibrary.org/b/olid/${edition.key.split("/").pop()}-L.jpg?default=false`,
    externalUrl: `https://openlibrary.org${edition.key}`,
  };
}

function relevantBookSuggestions(docs, bookType, query) {
  const tokens = suggestionTokens(query).filter((token) => token !== "by");
  const titleQuery = normalizeName(query.split(/\s+by\s+/i)[0]);
  const entries = docs.filter((doc) => /^\/works\/OL\d+W$/.test(doc.key || "") && doc.title)
    .map((doc) => {
      const book = formatBookSuggestion(doc, bookType);
      const titleText = normalizeName(book.title);
      const text = normalizeName(`${book.title} ${book.author}`);
      const comicMetadata = [...(doc.subject || []), ...(doc.editions?.docs?.[0]?.publisher || [])].join(" ");
      const comic = /comic|graphic novel|manga|marvel|dark horse|image comics|dc comics/i.test(comicMetadata);
      const score = tokens.filter((token) => titleText.includes(token)).length * 2 +
        (bookType === "comics" && comic ? 1 : 0);
      const titleRank = titleText === titleQuery ? 2 : titleText.startsWith(titleQuery) ? 1 : 0;
      return { book, text, score, titleRank };
    })
    .filter(({ text }) => tokens.every((token) => text.includes(token)))
    .sort((a, b) => b.titleRank - a.titleRank || b.score - a.score);
  const exactTitles = titleQuery && entries.filter(({ book }) => normalizeName(book.title).includes(titleQuery));
  return (exactTitles?.length ? exactTitles : entries).map(({ book }) => book);
}

function titleAuthorSearch(title, author) {
  const titleTerms = title.split(/\s+/).filter(Boolean).map(quote).join(" ");
  return `${titleTerms} AND author:${quote(author)}`;
}

export async function fetchBookSuggestions(bookType, kind, query, { signal } = {}) {
  if (!BOOK_TYPES[bookType] || !["title", "author"].includes(kind)) {
    throw new Error("Choose a valid book suggestion type.");
  }
  if (bookType === "manga") return fetchMangaSuggestions(kind, query, { signal });
  if (kind === "author") {
    const params = new URLSearchParams({ q: query, limit: "20" });
    const response = await openLibraryFetch(`https://openlibrary.org/search/authors.json?${params}`, signal);
    if (!response.ok) throw new Error(`Open Library author search failed (HTTP ${response.status})`);
    const data = await response.json();
    if (!Array.isArray(data.docs)) throw new Error("Open Library returned an invalid author response");
    const candidates = data.docs.filter((doc) =>
      doc.name && /^OL\d+A$/.test(String(doc.key || "").replace(/^\/authors\//, "")),
    ).map((doc) => formatAuthor(doc, bookType));
    return authorsWithImages(candidates, { signal, limit: 8 });
  }

  const parts = query.trim().split(/\s+by\s+/i);
  const search = parts.length === 2 && parts.every(Boolean)
    ? titleAuthorSearch(parts[0], parts[1])
    : query;
  const options = { limit: 30, fields: SUGGESTION_FIELDS };
  const data = await searchBooks(search, 1, signal, options);
  let matches = relevantBookSuggestions(data.docs, bookType, query);
  const words = query.trim().split(/\s+/);
  if (!matches.length && parts.length === 1 && words.length >= 3) {
    for (const count of [2, 1, 3]) {
      if (words.length <= count) continue;
      const title = words.slice(0, -count).join(" ");
      const author = words.slice(-count).join(" ");
      const fallback = await searchBooks(titleAuthorSearch(title, author), 1, signal, options);
      matches = relevantBookSuggestions(fallback.docs, bookType, query);
      if (matches.length) break;
    }
  }
  return matches.slice(0, 10);
}

// Query construction and pagination for book and comic discovery.
function buildFilterQuery(bookType, genres = [], authors = []) {
  return [groupFilter("subject", genres), groupFilter("author", authors), TYPE_FILTERS[bookType]]
    .filter(Boolean).map((part) => `(${part})`).join(" AND ");
}

export async function fetchFeaturedBooks(bookType, { signal } = {}) {
  if (bookType === "manga") return fetchFeaturedManga({ signal });
  if (!["standard", "comics"].includes(bookType)) throw new Error("Choose a valid book type.");
  const isStandard = bookType === "standard";
  const query = buildFilterQuery(bookType, [isStandard ? "fiction" : "superheroes"]);
  const data = await searchBooks(query, 1, signal, {
    limit: 100,
    fields: `${FIELDS},ratings_average,ratings_count,readinglog_count`,
    sort: isStandard ? "rating" : "readinglog",
  });
  const seen = new Set();
  return data.docs.filter((doc) => {
    if (!doc.key || !doc.title || !doc.cover_i) return false;
    if (isStandard && !(doc.ratings_average >= 4 && doc.ratings_count >= 10 && doc.ratings_count <= 100)) return false;
    const title = normalizeName(doc.title);
    if (seen.has(title)) return false;
    seen.add(title);
    return true;
  }).slice(0, 10).map((doc) => formatBook(doc, bookType));
}

async function searchSeriesMatches(bookType, name, signal) {
  const data = await searchBooks(`${buildFilterQuery(bookType)} AND title:${quote(name)}`, 1, signal);
  return data.docs.filter((doc) => doc.key && doc.title && normalizeName(doc.title).includes(normalizeName(name)));
}

export async function fetchBookSeriesPreview(bookType, name, { signal } = {}) {
  if (!BOOK_TYPES[bookType] || !name?.trim()) throw new Error("A book type and series name are required.");
  return (await searchSeriesMatches(bookType, name, signal))
    .slice(0, PREVIEW_SIZE)
    .map((doc) => formatBook(doc, bookType));
}

async function fetchPage(request, page, signal) {
  const data = await searchBooks(request.query, page, signal);
  return {
    items: data.docs.filter((doc) => doc.key && doc.title &&
      !(request.excludeKeys || []).includes(doc.key) &&
      !(doc.subject || []).some((subject) => (request.excludeSeries || []).includes(normalizeName(subject))) &&
      !(request.excludeTitlePrefixes || []).some((prefix) => normalizeName(doc.title).startsWith(prefix)))
      .map((doc) => formatBook(doc, request.bookType)),
    page,
    hasMore: page * PAGE_SIZE < data.numFound,
    request,
  };
}

export async function fetchBookResults(searchData, { signal } = {}) {
  const { bookType, genres = [], authors = [], query = [], series = [] } = searchData;
  if (!BOOK_TYPES[bookType]) throw new Error("Choose a valid book type.");
  if (bookType === "manga") return fetchMangaResults(searchData, { signal });
  const seeds = [...query, ...series];
  if (!seeds.length) {
    if (!genres.length && !authors.length) throw new Error("Choose a genre or author for your book search.");
    if (authors.length) {
      return Promise.all(authors.map(async (selected) => {
        const name = typeof selected === "string" ? selected : selected.name;
        const candidates = typeof selected === "object" && selected.authorKey
          ? [selected]
          : await findBookAuthors(name, bookType, { signal, limit: 30 });
        const matches = await bookAuthorsWithImages(candidates, { signal });
        if (!matches.length) {
          return { subgenreName: name, items: [], hasMore: false, emptyMessage: candidates.length
            ? `No matching author for "${name}" has a loadable photo.`
            : `Open Library could not find an exact author match for "${name}".` };
        }
        const authorKeys = matches.map((author) => author.authorKey).join(" OR ");
        const request = {
          bookType,
          query: `${buildFilterQuery(bookType, genres)} AND author_key:(${authorKeys})`,
        };
        return {
          subgenreName: name,
          sourceItems: matches,
          sourceNote: matches.length > 1
            ? "Multiple author records match this name. Showing up to six; open a card to view that author's works."
            : "",
          recommendationLabel: matches.length > 1 ? "Books by these matching authors" : "Books by this author",
          ...(await fetchPage(request, 1, signal)),
        };
      }));
    }
    return Promise.all(genres.map(async (genre) => {
      const request = { bookType, query: buildFilterQuery(bookType, [genre]) };
      return { subgenreName: genre, ...(await fetchPage(request, 1, signal)) };
    }));
  }

  return Promise.all(seeds.map(async (seed, index) => {
    const name = typeof seed === "string" ? seed : seed.title || seed.name;
    const isSeries = index >= query.length;
    let matches;
    if (typeof seed === "object" && seed.id) {
      matches = [seed];
    } else if (isSeries) {
      matches = await searchSeriesMatches(bookType, name, signal);
    } else {
      const byAuthor = /\s+by\s+/i.test(name);
      matches = byAuthor ? [] : (await searchBooks(`title:${quote(name)}`, 1, signal))
        .docs.filter((doc) => normalizeName(doc.title).includes(normalizeName(name)));
      if (!matches.length) {
        const tokens = name.split(/\s+/).filter((word) => word.toLowerCase() !== "by").map(normalizeName).filter(Boolean);
        matches = (await fetchBookSuggestions(bookType, "title", name, { signal }))
          .filter((book) => {
            const text = normalizeName(`${book.title} ${book.author}`);
            return tokens.every((token) => text.includes(token));
          });
      }
    }
    const source = matches[0];
    if (!source) return { subgenreName: name, emptyMessage: `Open Library could not find "${name}". Try another title.`, items: [], hasMore: false };
    const sourceItem = source.type === "book" ? source : formatBook(source, bookType);
    const seriesTags = (source.subject || source.subjects || [])
      .filter((subject) => typeof subject === "string" && /^series:.+/i.test(subject));
    let seriesMatches = isSeries ? matches : [];
    if (!isSeries && seriesTags.length) {
      const seriesData = await searchBooks(groupFilter("subject", seriesTags), 1, signal);
      const tags = seriesTags.map(normalizeName);
      seriesMatches = seriesData.docs.filter((doc) =>
        doc.key && doc.title && (doc.subject || []).some((subject) => tags.includes(normalizeName(subject))));
    }
    const previewItems = [sourceItem, ...seriesMatches.map((doc) =>
      doc.type === "book" ? doc : formatBook(doc, bookType))]
      .filter((item, position, items) => item.id && items.findIndex((other) => other.id === item.id) === position);
    const sourceItems = isSeries || seriesTags.length ? previewItems.slice(0, PREVIEW_SIZE) : undefined;
    const sourceNote = sourceItems
      ? "Up to six matching titles from Open Library; these may include related works and do not represent a complete series."
      : "";
    const availableSubjects = (source.subject || source.subjects || source.genres || [])
      .filter((subject) => subject && !/^(fiction|manga|comics|graphic novels|comic books|accessible book|protected daisy|series:.*)$/i.test(subject));
    const genreNames = new Set(BOOK_TYPES[bookType].genres.map((genre) => genre.toLowerCase()));
    const subjects = [
      ...availableSubjects.filter((subject) => genreNames.has(subject.toLowerCase())),
      ...availableSubjects.filter((subject) => !genreNames.has(subject.toLowerCase())),
    ].slice(0, 5);
    if (!subjects.length) {
      return {
        subgenreName: name, sourceItem, sourceItems, sourceNote, recommendationLabel: "Books with shared subjects",
        emptyMessage: "Open Library does not have enough subject information for this title. Try another title.",
        items: [], hasMore: false,
      };
    }
    const request = {
      bookType,
      query: `${buildFilterQuery(bookType, genres, authors)} AND ${groupFilter("subject", subjects)}`,
      excludeKeys: [...new Set([sourceItem.id, ...seriesMatches.map((doc) => doc.id || doc.key)])],
      excludeSeries: seriesTags.map(normalizeName),
      excludeTitlePrefixes: [
        ...(isSeries ? [name] : []),
        ...seriesTags.map((tag) => tag.slice(tag.indexOf(":") + 1)),
      ].map(normalizeName).filter((prefix) => prefix.length >= 5),
    };
    return {
      subgenreName: name,
      sourceItem,
      sourceItems,
      sourceNote,
      recommendationLabel: "Books with shared subjects",
      ...(await fetchPage(request, 1, signal)),
    };
  }));
}

export async function fetchMoreBookResults(group, { signal } = {}) {
  if (!group.request) throw new Error("Book search cannot be continued.");
  if (group.request.provider === "anilist") return fetchMoreMangaResults(group, { signal });
  return fetchPage(group.request, group.page + 1, signal);
}
