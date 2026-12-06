import { fetchBookAuthorWorks, formatAuthor, formatBook, openLibraryFetch, searchBooks } from "../../itemResults/books/bookResults.js";

const WORK_KEY = /^\/works\/OL\d+W$/;
const AUTHOR_KEY = /^\/authors\/OL\d+A$/;
const SERIES_KEY = /^\/series\/OL\d+L$/;
const EDITION_KEY = /^\/books\/OL\d+M$/;

// Open Library records and optional detail requests share the same error handling.
async function getCatalogRecord(path, signal) {
  const response = await openLibraryFetch(`https://openlibrary.org${path}`, signal);
  if (!response.ok) throw new Error(`Open Library request failed (HTTP ${response.status})`);
  const data = await response.json();
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Open Library returned an invalid catalog response");
  }
  return data;
}

const textValue = (value) => typeof value === "string" ? value : value?.value || "";
const names = (values) => Array.isArray(values) ? values.filter((value) => typeof value === "string" && value.trim()) : [];

async function capture(errors, label, signal, fetchDetails) {
  try {
    return await fetchDetails();
  } catch (error) {
    if (signal?.aborted) throw error;
    errors.push(`${label}: ${error.message}`);
    return null;
  }
}

export async function fetchBookAuthorDetails(author, { signal } = {}) {
  if (!/^OL\d+A$/.test(author.authorKey || "")) {
    throw new Error("Open Library author identity is missing.");
  }
  const errors = [];
  const [record, works] = await Promise.all([
    capture(errors, "Author information", signal, () => getCatalogRecord(`/authors/${author.authorKey}.json`, signal)),
    capture(errors, "Author works", signal, () => fetchBookAuthorWorks(author, { signal })),
  ]);
  return {
    bookAuthorInfo: record ? {
      birthDate: record.birth_date || author.birthDate,
      deathDate: record.death_date,
      personalName: record.personal_name && record.personal_name !== author.name ? record.personal_name : "",
      bio: textValue(record.bio),
    } : {},
    bookAuthorWorks: works || [],
    bookDetailErrors: errors,
  };
}

// Build a series preview from catalog records when a series identity is available.
async function fetchSeries(work, item, signal) {
  const seriesKey = (work.series || []).map((entry) => entry?.series?.key).find((key) => SERIES_KEY.test(key || ""));
  if (seriesKey) {
    const [series, seeds] = await Promise.all([
      getCatalogRecord(`${seriesKey}.json`, signal),
      getCatalogRecord(`${seriesKey}/seeds.json?limit=12`, signal),
    ]);
    if (!Array.isArray(seeds.entries)) throw new Error("Open Library returned an invalid series listing");
    const books = seeds.entries
      .filter((entry) => WORK_KEY.test(entry.url || "") && entry.url !== item.id && entry.title)
      .slice(0, 8)
      .map((entry) => ({
        ...formatBook({ key: entry.url, title: entry.title }, item.bookType),
        imageUrl: `https://covers.openlibrary.org/w/olid/${entry.url.split("/").pop()}-M.jpg?default=false`,
      }));
    return { name: series.name || "", books };
  }

  const subject = [...(work.subjects || []), ...(item.subjects || [])]
    .find((value) => typeof value === "string" && /^series:.+/i.test(value));
  if (!subject) return { name: "", books: [] };
  const escapedSubject = subject.replace(/[\\"]/g, "\\$&");
  const data = await searchBooks(`subject:"${escapedSubject}"`, 1, signal, { limit: 12 });
  const books = data.docs
    .filter((doc) => WORK_KEY.test(doc.key || "") && doc.key !== item.id && doc.title &&
      (doc.subject || []).some((value) => value.toLowerCase() === subject.toLowerCase()))
    .slice(0, 8)
    .map((doc) => formatBook(doc, item.bookType));
  return { name: subject.slice(subject.indexOf(":") + 1).replace(/_/g, " "), books };
}

export async function fetchBookDetails(item, { signal } = {}) {
  if (!WORK_KEY.test(item.id || "")) throw new Error("Open Library work identity is missing.");
  const errors = [];
  const [work, editions] = await Promise.all([
    capture(errors, "Book information", signal, () => getCatalogRecord(`${item.id}.json`, signal)),
    capture(errors, "Edition information", signal, async () => {
      if (EDITION_KEY.test(item.editionKey || "")) {
        return [await getCatalogRecord(`${item.editionKey}.json`, signal)];
      }
      const data = await getCatalogRecord(`${item.id}/editions.json?limit=10`, signal);
      if (!Array.isArray(data.entries)) throw new Error("Open Library returned an invalid edition listing");
      return data.entries;
    }),
  ]);
  const editionScore = (entry) =>
    (names(entry.publishers).length ? 1 : 0) +
    (entry.number_of_pages ? 1 : 0) +
    (entry.publish_date ? 1 : 0) +
    (Array.isArray(entry.contributors) && entry.contributors.some((credit) => credit?.name) ? 1 : 0);
  const edition = editions?.reduce((best, entry) =>
    editionScore(entry) > (best ? editionScore(best) : 0) ? entry : best, null);
  const bookEdition = edition ? {
    title: edition.title,
    publisher: names(edition.publishers).join(", "),
    publishDate: edition.publish_date,
    pages: edition.number_of_pages,
    credits: (Array.isArray(edition.contributors) ? edition.contributors : [])
      .filter((credit) => credit?.name)
      .slice(0, 10)
      .map((credit) => credit.role ? `${credit.name} (${credit.role})` : credit.name),
    url: EDITION_KEY.test(edition.key || "") ? `https://openlibrary.org${edition.key}` : "",
  } : null;
  const authorEntries = item.editionKey && edition?.authors?.length ? edition.authors : work?.authors || [];
  const authorKeys = [...new Set(authorEntries
    .map((entry) => entry?.author?.key || entry?.key)
    .filter((key) => AUTHOR_KEY.test(key || "")))].slice(0, 6);
  const [series, authors] = await Promise.all([
    work ? capture(errors, "Series information", signal, () => fetchSeries(work, item, signal)) : null,
    Promise.all(authorKeys.map((key) => capture(errors, "Author information", signal, async () => {
      const author = await getCatalogRecord(`${key}.json`, signal);
      if (!author.name) throw new Error("Open Library author name is missing");
      return formatAuthor({ ...author, key }, item.bookType);
    }))),
  ]);
  return {
    bookDescription: textValue(work?.description),
    bookEdition,
    bookSeries: series || { name: "", books: [] },
    bookAuthors: authors.filter(Boolean),
    bookDetailErrors: errors,
  };
}
