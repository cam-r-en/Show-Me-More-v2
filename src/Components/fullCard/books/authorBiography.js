import { fetchWithTimeout } from "../../requestQueue.js";
import { cachedPublicResponse } from "../../catalogCache.js";

const normalizedWords = (value) => String(value || "").normalize("NFKD")
  .replace(/\p{M}/gu, "").toLowerCase()
  .split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const normalizeName = (value) => normalizedWords(value).map((part) => part.replace(/ou$/, "o")).sort().join(" ");
const normalizeText = (value) => normalizedWords(value).join(" ");

// Prefer catalog biographies and verify Wikipedia matches against known works.
function catalogBiography(value) {
  const paragraphs = String(value || "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/__|\*\*|~~/g, "")
    .split(/\n\s*\n/);
  return paragraphs.map((paragraph) => paragraph.split("\n")
    .filter((line) => !/^\s*(?:[-*•]|(?:favorite|trivia|birthday|blood type|hometown|website)\b[^:]*:)/i.test(line))
    .join(" ").trim())
    .find((paragraph) => /\b(?:is|was|are|were|writes|wrote|known for)\b/i.test(paragraph) &&
      /\b(?:author|writer|novelist|mangaka|manga artist|comic(?:s| book)? (?:artist|creator|writer)|illustrator|poet|journalist|historian|researcher|cartoonist|playwright)\b/i.test(paragraph)) || "";
}

function matchingTitle(title, names) {
  const base = String(title || "").replace(/\s+\((?:author|writer|novelist|manga artist|manga artists|cartoonist|illustrator|poet|comics artist|comics writer)\)$/i, "");
  const candidate = normalizeName(base);
  return candidate && names.some((name) => normalizeName(name) === candidate);
}

function corroborates(summary, authorInfo, works) {
  const identityText = `${summary.description || ""} ${summary.extract || ""}`;
  if (!/\b(?:author|writer|novelist|mangaka|manga artist|comic(?:s| book)?|illustrator|poet|journalist|historian|researcher|cartoonist|playwright)\b/i.test(identityText)) return false;
  const year = String(authorInfo.birthDate || "").match(/\b(?:1[5-9]\d{2}|20\d{2})\b/)?.[0];
  const birthText = `${summary.description || ""} ${(summary.extract || "").slice(0, 250)}`;
  const describedBirthYear = birthText.match(/\bborn\b[^().;]{0,60}?\b(1[5-9]\d{2}|20\d{2})\b/i)?.[1] ||
    String(summary.description || "").match(/\((?:[^()]{0,30}?\b)?(1[5-9]\d{2}|20\d{2})\s*[–—-]\s*(?:\d{4}|present|[)])/i)?.[1];
  if (year && describedBirthYear && year !== describedBirthYear) return false;
  if (year && year === describedBirthYear) return true;
  const text = ` ${normalizeText(summary.extract || "")} `;
  return works.some((work) => {
    const title = normalizeText(work.title || work.name);
    return title.length >= 8 && text.includes(` ${title} `);
  });
}

async function wikipediaBiography(author, authorInfo, works, signal) {
  const names = [author.name, authorInfo.personalName].filter(Boolean);
  const params = new URLSearchParams({
    action: "query", list: "search", srsearch: author.name, format: "json", origin: "*", srlimit: "10",
  });
  const searchUrl = `https://en.wikipedia.org/w/api.php?${params}`;
  const response = await cachedPublicResponse(searchUrl, () => fetchWithTimeout(searchUrl, { signal }), signal);
  if (!response.ok) throw new Error(`Wikipedia search failed (HTTP ${response.status})`);
  const data = await response.json();
  if (!Array.isArray(data.query?.search)) throw new Error("Wikipedia returned an invalid search response");
  const candidates = data.query.search.filter((result) => matchingTitle(result.title, names)).slice(0, 3);
  for (const result of candidates) {
    const summaryUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(result.title.replace(/ /g, "_"))}`;
    const summaryResponse = await cachedPublicResponse(summaryUrl, () => fetchWithTimeout(summaryUrl, { signal }), signal);
    if (summaryResponse.status === 404) continue;
    if (!summaryResponse.ok) throw new Error(`Wikipedia summary failed (HTTP ${summaryResponse.status})`);
    const summary = await summaryResponse.json();
    if (summary.type === "standard" && summary.extract && matchingTitle(summary.title, names) &&
      ((author.wikidataId && summary.wikibase_item === author.wikidataId) ||
        corroborates(summary, authorInfo, works))) {
      return {
        bio: summary.extract,
        bioSourceUrl: summary.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(summary.title.replace(/ /g, "_"))}`,
        bioSourceLabel: "Wikipedia",
      };
    }
  }
  return null;
}

export async function fetchAuthorBiography(author, details, { signal } = {}) {
  const info = details.bookAuthorInfo || {};
  const works = details.bookAuthorWorks || [];
  const sourceBio = catalogBiography(info.bio);
  let wikipediaError;
  try {
    const biography = await wikipediaBiography(author, info, works, signal);
    if (biography) return biography;
  } catch (error) {
    if (signal?.aborted) throw error;
    wikipediaError = error;
  }
  if (sourceBio) {
    if (wikipediaError) console.warn("Wikipedia author biography lookup failed:", wikipediaError);
    return {
      bio: sourceBio,
      bioSourceUrl: author.externalUrl || "",
      bioSourceLabel: author.provider === "anilist" ? "AniList" : "Open Library",
    };
  }
  const titles = works.slice(0, 2).map((work) => work.title || work.name).filter(Boolean);
  return {
    bio: titles.length
      ? `${author.name} is listed as a ${author.provider === "anilist" ? "creator" : "book author"} of ${titles.join(" and ")}. A fuller biography is not available.`
      : "A reliable biography is not available for this author.",
    bioSourceUrl: titles.length ? author.externalUrl || "" : "",
    bioSourceLabel: author.provider === "anilist" ? "AniList" : "Open Library",
    biographyError: wikipediaError ? `Biography: ${wikipediaError.message}` : "",
  };
}
