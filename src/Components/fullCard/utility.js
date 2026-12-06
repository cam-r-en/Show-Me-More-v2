import { FALLBACK_GAME_IMAGE } from "../itemResults/games/gameResults.js";

const FALLBACK_ALBUM_IMAGE = `${import.meta.env.BASE_URL}imgs/Default%20%5BAlbums%5D.png`;
const FALLBACK_ARTIST_IMAGE = `${import.meta.env.BASE_URL}imgs/Default%20%5BArtists%5D.png`;
const FALLBACK_SONG_IMAGE = `${import.meta.env.BASE_URL}imgs/Default%20%5BSongs%5D.png`;
const FALLBACK_BOOK_IMAGE = `${import.meta.env.BASE_URL}imgs/Books/Default%20%5BBooks%5D.png`;
const FALLBACK_BOOK_AUTHOR_IMAGE = `${import.meta.env.BASE_URL}imgs/Books/Default%20%5BAuthors%5D.png`;

// Ignore punctuation and letter case when comparing provider search results.
export const normalizeMusicName = (name) =>
  name.toLowerCase().replace(/[^a-z0-9]/g, "");

export const isSingleMusicRelease = (item) => {
  const releaseType = String(
    item?.albumType || item?.collectionType || "",
  ).toLowerCase();
  const releaseName = String(
    item?.collectionName || item?.album?.name || item?.album || "",
  );
  const isEp =
    releaseType === "ep" || /\bep(?:\]|\))?$/i.test(releaseName.trim());
  if (isEp) return false;

  return (
    releaseType === "single" ||
    /\s[-–—]\s*single$/i.test(releaseName)
  );
};

// Filter non-standard releases out of artist album and track highlights.
export const isNonStandardAlbumTitle = (title) => {
  const albumTitle = String(title || "");
  const isLiveRecording =
    /(?:^|[\s:])live(?:\s+(?:at|from|in|on|recording|album|concert|session|performance|tour)\b|\s*[:\-–—]|\s*\(|$)/i.test(
      albumTitle,
    ) || /\b(?:unplugged|live session)\b/i.test(albumTitle);
  const isCompilation =
    /\b(?:greatest(?:\s+hits)?|best of|compilation|anthology|collection|soundtrack|essentials?|curtain call|hits|number\s+ones?|definitive|indispensable|discography|up next|artist of the year|this is it|in the mix)\b/i.test(
      albumTitle,
    ) ||
    /:\s*the album$/i.test(albumTitle) ||
    /\bhistory\s*[-:]\s*past,\s*present\b/i.test(albumTitle);
  const isShortRelease =
    /\b(?:single|ep)\s*\)?$/i.test(albumTitle);
  const isAlternateEdition =
    /\b(?:deluxe|expanded|anniversary|remaster(?:ed)?|special edition|apple music edition|collectors?|bonus tracks?|instrumentals?)\b/i.test(
      albumTitle,
    );

  return (
    isLiveRecording ||
    isCompilation ||
    isShortRelease ||
    isAlternateEdition
  );
};

// Normalize provider-formatted collaborations into names for credit matching.
export const splitArtistCredits = (artistCredit) =>
  String(artistCredit || "")
    .split(/,\s*|\s*&\s*|\s+\band\b\s+|\s*\/\s*/i)
    .map((artistName) => artistName.trim())
    .filter(Boolean);

// Separate a track title from any featured-artist text embedded in the title.
export const parseTrackCredits = (trackName) => {
  const title = String(trackName || "");
  const bracketedFeature =
    title.match(/\(\s*(?:feat(?:uring)?|ft)\.?\s+([^)]+)\)/i) ||
    title.match(/\[\s*(?:feat(?:uring)?|ft)\.?\s+([^\]]+)\]/i) ||
    title.match(/\(\s*(?:with|w\/)\s+([^)]+)\)/i) ||
    title.match(/\[\s*(?:with|w\/)\s+([^\]]+)\]/i);
  const trailingFeature =
    title.match(/\s+(?:feat(?:uring)?|ft)\.?\s+(.+)$/i) ||
    title.match(/\s+w\/\s+(.+)$/i) ||
    title.match(/\s+-\s+with\s+(.+)$/i) ||
    title.match(/\s+with\s+([A-Z][\w'’&.-]*(?:\s+[\w'’&.-]+)*)$/);
  const featureText = bracketedFeature?.[1] || trailingFeature?.[1];
  const featuredArtists = featureText
    ? splitArtistCredits(featureText.replace(/[.!?]+$/, ""))
    : [];

  return {
    title: bracketedFeature
      ? title.replace(bracketedFeature[0], "").trim()
      : trailingFeature
        ? title.replace(trailingFeature[0], "").trim()
        : title,
    featuredArtists,
  };
};

export const getFallbackItemImage = (item) => {
  const type = (item?.type || item?.mediaType || "").toLowerCase();
  if (type === "game") return FALLBACK_GAME_IMAGE;
  if (type === "artist") return FALLBACK_ARTIST_IMAGE;
  if (type === "book-author") return FALLBACK_BOOK_AUTHOR_IMAGE;
  if (type === "song") return FALLBACK_SONG_IMAGE;
  if (type === "book") return FALLBACK_BOOK_IMAGE;
  return FALLBACK_ALBUM_IMAGE;
};

// Apple artwork URLs include the requested thumbnail size in the path.
export const getHighResolutionArtworkUrl = (imageUrl) => {
  if (
    typeof imageUrl !== "string" ||
    !/\.mzstatic\.com\//i.test(imageUrl)
  ) {
    return imageUrl || "";
  }

  return imageUrl.replace(/\/\d+x\d+bb(?=[./-])/i, "/1000x1000bb");
};

// Support image fields used by the different APIs; games use the shared local fallback.
export const getItemImage = (item, customImages = {}) => {
  if (!item) return FALLBACK_ALBUM_IMAGE;
  const imageUrl =
    customImages[item.name] ||
    item.imageUrl ||
    item.image ||
    item.coverUrl ||
    item.posterUrl ||
    item.icons?.[0]?.url ||
    item.images?.[0]?.url ||
    item.background_image ||
    item.image_background ||
    getFallbackItemImage(item);
  return getHighResolutionArtworkUrl(imageUrl);
};

// Convert seconds to a compact duration for display in the modal.
export const formatDuration = (totalSeconds) => {
  if (!totalSeconds || isNaN(totalSeconds)) return null;
  const minutes = Math.floor(totalSeconds / 60);
  const hours = Math.floor(minutes / 60);
  const remainingMins = minutes % 60;
  if (hours > 0) {
    return `${hours} hr ${remainingMins} min`;
  }
  return `${minutes} mins`;
};

// Format track durations as minutes and seconds rather than rounded minutes.
export const formatTrackDuration = (durationMs) => {
  const totalSeconds = Math.floor(Number(durationMs) / 1000);
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return null;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
};

// Turn provider HTML into readable text, optionally keep album summaries to
// their first paragraph, and shorten long descriptions without cutting a word.
export const toPlainText = (value, firstParagraph = false) => {
  if (!value) return "";
  let source = String(value);
  if (firstParagraph) {
    const paragraph = source.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i);
    source = paragraph?.[1] || source.split(/\n\s*\n/)[0];
  }
  const markup = source.replace(/<\/(p|div|li)>/gi, " ");
  const parsed = new DOMParser().parseFromString(markup, "text/html");
  const plainText = (parsed.body.textContent || "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\s+([.,!?;:])/g, "$1")
    .replace(/(?:\.\s*){2,}$/, ".");

  const maxLength = 400;
  if (plainText.length <= maxLength) return plainText;

  const excerpt = plainText.slice(0, maxLength);
  const lastSpace = excerpt.lastIndexOf(" ");
  const wordBoundary = lastSpace > maxLength * 0.8 ? lastSpace : maxLength;
  return `${excerpt.slice(0, wordBoundary).trimEnd().replace(/[.,!?;:]+$/, "")}...`;
};

export const formatDisplayDate = (value) => {
  const match = String(value).match(
    /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/,
  );
  if (!match) return value;

  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return value;
  }

  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
};

// Build a consistent list of modal details from the fields each provider returns.
export const getItemDetails = (item) => {
  if (!item) return [];
  const details = [];
  const seenLabels = new Set();

  const addDetail = (label, value) => {
    const key = label.toLowerCase();
    if (value !== undefined && value !== null && value !== "" && !seenLabels.has(key)) {
      seenLabels.add(key);
      details.push({ label, value });
    }
  };
  const formatCreditNames = (value) => {
    const credits = Array.isArray(value) ? value : [value];
    return [
      ...new Set(
        credits
          .map((credit) =>
            typeof credit === "string" ? credit : credit?.name || "",
          )
          .filter(Boolean),
      ),
    ].join(", ");
  };

  // Normalize provider-specific creator fields to one human-readable label.
  const creator = item.creator || item.author || item.developers || item.developer || item.director || item.artist;
  if (creator) {
    const creatorLabel =
      item.author
        ? "Author"
        : item.developers || item.developer
          ? "Developer"
          : item.director
            ? "Director"
            : ["album", "song"].includes(item.type)
              ? "Artist"
              : "Creator";
    addDetail(creatorLabel, creator);
  }
  if (item.type === "book-author" && item.birthDate) {
    addDetail("Born", formatDisplayDate(item.birthDate));
  }
  if (item.type === "book-author") {
    addDetail("Died", item.deathDate ? formatDisplayDate(item.deathDate) : "");
    addDetail(item.provider === "anilist" ? "Native name" : "Full name", item.personalName);
  }
  if (item.type === "book") {
    addDetail("Series", item.bookSeries?.name);
    addDetail("Catalog edition", item.bookEdition?.title);
    addDetail("Edition publisher", item.bookEdition?.publisher);
    addDetail("Edition published", item.bookEdition?.publishDate);
    addDetail("Edition pages", item.bookEdition?.pages);
    addDetail("Edition credits", item.bookEdition?.credits?.join(", "));
    addDetail("Volumes", item.mangaDetails?.volumes);
    addDetail("Chapters", item.mangaDetails?.chapters);
    addDetail("Status", item.mangaDetails?.status?.replace(/_/g, " ").toLowerCase());
  }

  // Genre cards already identify their own genre in the title, so don't repeat it.
  const activeGenres = item.genres?.length > 0 ? item.genres : item.tags;
  const isGenreItem = ["genre", "tag", "category", "game-genre"].includes((item.type || "").toLowerCase());
  if (!isGenreItem && Array.isArray(activeGenres) && activeGenres.length > 0) {
    const genreList = activeGenres.map((g) => (typeof g === "string" ? g : g.name)).join(", ");
    addDetail("Genres", genreList);
  } else if (!isGenreItem && (item.genre || item.primaryGenreName)) {
    addDetail("Genres", item.genre || item.primaryGenreName);
  }

  if (item.type === "song") {
    if (!item.isSingleRelease && !isSingleMusicRelease(item)) {
      addDetail(
        "Album",
        item.collectionName ||
          item.album?.name ||
          (typeof item.album === "string" ? item.album : ""),
      );
    }
    addDetail("Featuring", formatCreditNames(item.featuredArtists));
    addDetail("Writers", formatCreditNames(item.writers));
    addDetail("Composers", formatCreditNames(item.composers));
    addDetail("Lyricists", formatCreditNames(item.lyricists));
    addDetail("Producers", formatCreditNames(item.producers));
    addDetail("Labels", formatCreditNames(item.labels));
  } else if (["artist", "album", "music"].includes(item.type)) {
    addDetail("Labels", formatCreditNames(item.labels));
  }

  // Game detail cards expose their available RAWG platforms as one readable field.
  if (item.type === "game" && item.platforms) {
    addDetail("Platforms", item.platforms);
  }

  if (item.mangaDetails?.releaseDate || item.releaseDate || item.year || item.released) {
    addDetail(
      "Released",
      formatDisplayDate(item.mangaDetails?.releaseDate || item.releaseDate || item.year || item.released),
    );
  }

  // Use the most relevant available score, rather than showing multiple score types.
  if (item.rating) {
    addDetail("Rating", item.rating);
  } else if (item.matchScore) {
    addDetail("Similarity Match", item.matchScore);
  } else if (item.popularity !== undefined && item.popularity !== null) {
    const cleanNum = String(item.popularity).replace(/(\/100)+$/g, "");
    addDetail("Popularity", `${cleanNum}/100`);
  }
  if (item.esrbRating) {
    addDetail("ESRB Rating", item.esrbRating);
  }

  if (item.followers) addDetail("Followers", item.followers);
  if (item.metricsCount) addDetail("Engagement", item.metricsCount);

  const itemCount =
    item.itemCount ||
    (item.type === "album" && item.trackCount
      ? `${item.trackCount} tracks`
      : null);
  if (itemCount) {
    addDetail(
      item.type === "book"
        ? "Pages"
        : item.type === "game"
          ? "Levels / Modes"
          : item.type === "album"
            ? "Tracks"
            : "Length",
      itemCount,
    );
  }
  if (item.length) addDetail("Duration", item.length);

  // Album subtitles can provide an artist name; artist subtitles are genre labels.
  if (
    item.type !== "artist" &&
    item.type !== "book-author" &&
    item.subtitle &&
    !item.matchScore &&
    !seenLabels.has("creator") &&
    !seenLabels.has("author") &&
    !seenLabels.has("developer") &&
    !seenLabels.has("artist")
  ) {
    addDetail("Artist", item.subtitle);
  }

  // Descriptions are plain text and album summaries are limited to their first paragraph.
  if (item.bio || item.description || item.about || item.summary) {
    addDetail("Description", toPlainText(item.bio || item.description || item.about || item.summary, item.type === "album"));
  }

  return details;
};