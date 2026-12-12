import { useState, useEffect } from "react";
import {
  fetchGameSeriesResults,
  fetchPopularConsoleExclusives,
  igdbFetch,
} from "../itemResults/games/gameResults.js";
import {
  findBookAuthors,
  bookAuthorsWithImages,
  fetchBookResults,
  fetchBookSeriesPreview,
} from "../itemResults/books/bookResults.js";
import {
  findMangaAuthors,
  fetchMangaAuthorDetails,
  fetchMangaDetails,
  fetchMangaSeriesPreview,
} from "../itemResults/books/mangaResults.js";
import { authorsWithImages } from "../itemResults/books/authorImages.js";
import {
  fetchBookAuthorDetails,
  fetchBookDetails,
} from "./books/bookDetails.js";
import { fetchAuthorBiography } from "./books/authorBiography.js";
import { formatArtistDisplayName, getSpotifyAccessToken } from "../homeAPI.js";
import {
  fetchSpotifyAlbumTracks,
  fetchMusicBrainzAlbumLabels,
  fetchMusicBrainzArtistLabels,
  fetchMusicBrainzRecordingCredits,
  fetchVerifiedArtistDetails,
  fetchWikipediaArtistSummary,
  fetchWikipediaSummary,
  lookupItunes as lookupItunesPage,
  searchItunes as searchItunesPage,
  searchSpotifyItem,
} from "./music/mediaAPI.js";
import {
  isSingleMusicRelease,
  getFallbackItemImage,
  isNonStandardAlbumTitle,
  formatTrackDuration,
  normalizeMusicName,
  parseTrackCredits,
  splitArtistCredits,
} from "./utility.js";

// Keep umbrella-genre descriptions broad when Wikipedia search resolves to a narrower genre.
const musicGenreDescriptions = {
  alternative:
    "Alternative is a broad umbrella for music that sits outside or challenges mainstream conventions. It spans distinct styles, including indie and alternative rock, alternative hip-hop, and alternative R&B, rather than describing one single sound.",
  metal:
    "Metal, or heavy metal, is a rock genre known for amplified distortion, heavy guitar riffs, forceful rhythms, and powerful vocals. Its many subgenres range from traditional heavy metal and thrash to doom and death metal.",
};

function withLoggedFallback(promise, message, fallback) {
  return promise.catch((error) => {
    if (error?.name === "AbortError") throw error;
    if (error?.name === "MusicBrainzRequestError" && error.retryable) {
      const optionalDetails = message
        .replace(/^Error fetching /, "")
        .replace(/ from MusicBrainz:?$/, "");
      console.warn(
        `MusicBrainz is temporarily unavailable; ${optionalDetails} will be omitted.`,
      );
    } else {
      console.error(message, error);
    }
    return fallback;
  });
}

function matchesArtist(candidateArtist, selectedArtist) {
  return (
    normalizeMusicName(formatArtistDisplayName(candidateArtist)) ===
    normalizeMusicName(formatArtistDisplayName(selectedArtist))
  );
}

function matchesArtistCredit(artistCredit, selectedArtist) {
  if (matchesArtist(artistCredit, selectedArtist)) return true;
  return splitArtistCredits(artistCredit).some((artistName) =>
    matchesArtist(artistName, selectedArtist),
  );
}

function getArtistCreditNames(credits) {
  const values = Array.isArray(credits) ? credits : [credits];
  return new Set(
    values
      .flatMap((credit) => {
        const name = typeof credit === "string" ? credit : credit?.name || "";
        return [name, ...splitArtistCredits(name)];
      })
      .map(normalizeMusicName)
      .filter(Boolean),
  );
}

function isOfficialAlbumTrack(track, albumArtist) {
  if (
    !albumArtist ||
    /^(?:various artists?|unknown artist)$/i.test(albumArtist.trim())
  ) {
    return true;
  }
  const albumCredits = getArtistCreditNames(albumArtist);
  const trackCredits = getArtistCreditNames(
    track.artists?.length ? track.artists : track.artistName,
  );
  if (!trackCredits.size) return true;
  return [...trackCredits].some((credit) => albumCredits.has(credit));
}

function getAlbumEditionBaseTitle(title) {
  return String(title || "")
    .replace(
      /\s*(?:\(|\[)[^)]*(?:deluxe|expanded|anniversary|remaster(?:ed)?|special|collector|bonus\s+tracks?)[^)]*(?:\)|\])\s*$/i,
      "",
    )
    .replace(
      /\s*[-:–—]\s*(?:deluxe|expanded|anniversary|remaster(?:ed)?|special|collector|bonus\s+tracks?)[\w\s'’.-]*$/i,
      "",
    )
    .trim();
}

async function fetchWikipediaAlbumSummary(albumTitle, artistName) {
  const titleCandidates = [
    ...new Set(
      [getAlbumEditionBaseTitle(albumTitle), albumTitle].filter(Boolean),
    ),
  ];

  for (const title of titleCandidates) {
    const isSelfTitled =
      normalizeMusicName(title) === normalizeMusicName(artistName);
    const preferredTitle = isSelfTitled ? `${title} (album)` : title;
    const details = await fetchWikipediaSummary(
      `${artistName} ${title} album`.trim(),
      preferredTitle,
      `${artistName} album`.trim(),
      { requireContext: true, searchLimit: 20 },
    );
    if (details.bio) return details;
  }

  return {};
}

function getAlbumTrack(track, albumArtist) {
  const fullName = track.trackName || track.name || "";
  const parsedCredits = parseTrackCredits(fullName);
  const featuredArtists = [...parsedCredits.featuredArtists];
  const artistCredit = track.artistName || "";
  const albumArtistIndex = albumArtist
    ? artistCredit.toLowerCase().indexOf(albumArtist.toLowerCase())
    : -1;
  const artistCreditWithoutAlbumArtist =
    albumArtistIndex < 0
      ? artistCredit
      : `${artistCredit.slice(0, albumArtistIndex)}${artistCredit.slice(
          albumArtistIndex + albumArtist.length,
        )}`.replace(
          /^\s*(?:,|&|\/|\band\b)\s*|\s*(?:,|&|\/|\band\b)\s*$/gi,
          "",
        );
  const creditedArtists = Array.isArray(track.artists)
    ? track.artists
        .map((artist) =>
          typeof artist === "string" ? artist : artist?.name || "",
        )
        .filter((artist) => artist && !matchesArtist(artist, albumArtist))
    : matchesArtist(artistCredit, albumArtist)
      ? []
      : splitArtistCredits(artistCreditWithoutAlbumArtist);

  for (const artist of creditedArtists) {
    if (
      !featuredArtists.some((featuredArtist) =>
        matchesArtist(featuredArtist, artist),
      )
    ) {
      featuredArtists.push(artist);
    }
  }

  return {
    name: parsedCredits.title,
    trackId: track.trackId || null,
    collectionId: track.collectionId || null,
    collectionName: track.collectionName || null,
    collectionArtistName: track.collectionArtistName || null,
    collectionType: track.collectionType || null,
    albumType: track.albumType || null,
    trackCount: Number(track.trackCount) || null,
    collectionViewUrl: track.collectionViewUrl || null,
    artistName: track.artistName || albumArtist,
    releaseDate: track.releaseDate || null,
    primaryGenreName: track.primaryGenreName || null,
    country: track.country || null,
    externalUrl:
      track.trackViewUrl ||
      track.externalUrl ||
      track.external_urls?.spotify ||
      "",
    durationMs: Number(track.trackTimeMillis || track.durationMs) || null,
    featuredArtists,
    isExplicit:
      track.trackExplicitness === "explicit" || track.explicit === true
        ? true
        : null,
  };
}

// Load provider-specific details for the selected item, then return one
// display-ready object that the modal can render consistently.
export function useItemDetails(item, retryVersion = 0) {
  const [extraDetails, setExtraDetails] = useState(null);
  const [loadedItemIdentity, setLoadedItemIdentity] = useState(null);
  // Tag fetched data with the selected item so an old request cannot leak into a new modal.
  const itemIdentity = item
    ? `${item.type || item.mediaType || ""}:${item.id ?? item.slug ?? item.name ?? item.title}`
    : null;
  const loadIdentity = `${itemIdentity}:${retryVersion}`;

  useEffect(() => {
    // Prevent an older request from updating state after the item changes or modal closes.
    let isMounted = true;
    if (!item) return;
    const pendingRequests = [];
    const bookController = new AbortController();
    const artistController = new AbortController();
    const lookupItunes = (id, entity, options = {}) =>
      lookupItunesPage(id, entity, { ...options, signal: artistController.signal });
    const searchItunes = async (entity, term, attribute) => {
      const { items } = await searchItunesPage(entity, term, {
        attribute,
        signal: artistController.signal,
      });
      return items;
    };
    const updateExtraDetails = (details) => {
      if (!isMounted) return;
      setExtraDetails((previous) => ({
        ...(previous?.itemIdentity === itemIdentity ? previous : {}),
        ...details,
        itemIdentity,
      }));
    };

    const itemName = item.name || item.title;
    const rawType = (item.type || item.mediaType || "").toLowerCase();

    // Infer a type for older or inconsistent items that do not include `type`.
    let resolvedType = rawType;
    if (!resolvedType) {
      if (item.artist || item.album) resolvedType = "album";
      else if (item.background_image || item.added !== undefined || item.slug)
        resolvedType = "game";
      else if (item.summary || (!item.listeners && !item.playcount))
        resolvedType = "genre";
      else resolvedType = "artist";
    }

    // Books: resolve author identity, shelf previews, and provider-specific details.
    if (resolvedType === "book-author") {
      pendingRequests.push(
        (async () => {
          updateExtraDetails({ bookDetailErrors: [] });
          const candidates = item.authorKey
            ? [item]
            : item.bookType === "manga"
              ? await findMangaAuthors(itemName, {
                  signal: bookController.signal,
                  limit: 25,
                })
              : await findBookAuthors(itemName, item.bookType, {
                  signal: bookController.signal,
                  limit: 30,
                });
          const matches = item.authorKey
            ? candidates
            : item.bookType === "manga"
              ? await authorsWithImages(candidates, {
                  signal: bookController.signal,
                })
              : await bookAuthorsWithImages(candidates, {
                  signal: bookController.signal,
                });
          if (!matches.length) {
            throw new Error(
              candidates.length
                ? `No matching author for "${itemName}" has a loadable photo.`
                : `No author match found for "${itemName}".`,
            );
          }
          if (matches.length > 1) {
            updateExtraDetails({
              bookAuthorMatches: matches,
              bookAuthorWorks: [],
              bookAuthorResolved: null,
            });
            return;
          }
          updateExtraDetails({
            bookAuthorResolved: matches[0],
            bookAuthorMatches: [],
          });
          const details =
            matches[0].provider === "anilist"
              ? await fetchMangaAuthorDetails(matches[0], {
                  signal: bookController.signal,
                })
              : await fetchBookAuthorDetails(matches[0], {
                  signal: bookController.signal,
                });
          updateExtraDetails({
            ...details,
            bookAuthorInfo: { ...details.bookAuthorInfo, bio: "" },
          });
          const biography = await fetchAuthorBiography(matches[0], details, {
            signal: bookController.signal,
          });
          updateExtraDetails({
            bookAuthorInfo: { ...details.bookAuthorInfo, bio: biography.bio },
            bioSourceUrl: biography.bioSourceUrl,
            bioSourceLabel: biography.bioSourceLabel,
            bookDetailErrors: [
              ...details.bookDetailErrors,
              ...(biography.biographyError ? [biography.biographyError] : []),
            ],
          });
        })().catch((error) => {
          if (!bookController.signal.aborted) {
            updateExtraDetails({ bookDetailErrors: [error.message] });
          }
        }),
      );
    } else if (resolvedType === "book" && item.shelf === "genres") {
      pendingRequests.push(
        (async () => {
          updateExtraDetails({ bookDetailErrors: [] });
          const [group] = await fetchBookResults(
            { bookType: item.bookType, genres: [itemName] },
            { signal: bookController.signal },
          );
          updateExtraDetails({ bookGenrePreview: group.items.slice(0, 6) });
        })().catch((error) => {
          if (!bookController.signal.aborted)
            updateExtraDetails({ bookDetailErrors: [error.message] });
        }),
      );
    } else if (resolvedType === "book" && item.shelf === "series") {
      pendingRequests.push(
        (async () => {
          updateExtraDetails({ bookDetailErrors: [] });
          const books =
            item.bookType === "manga"
              ? await fetchMangaSeriesPreview(itemName, {
                  signal: bookController.signal,
                })
              : await fetchBookSeriesPreview(item.bookType, itemName, {
                  signal: bookController.signal,
                });
          updateExtraDetails({ bookSeriesPreview: books });
        })().catch((error) => {
          if (!bookController.signal.aborted) {
            updateExtraDetails({ bookDetailErrors: [error.message] });
          }
        }),
      );
    } else if (resolvedType === "book" && !item.shelf) {
      pendingRequests.push(
        (async () => {
          updateExtraDetails({ bookDetailErrors: [] });
          const details =
            item.provider === "anilist"
              ? await fetchMangaDetails(item, { signal: bookController.signal })
              : await fetchBookDetails(item, { signal: bookController.signal });
          updateExtraDetails(details);
        })().catch((error) => {
          if (!bookController.signal.aborted) {
            updateExtraDetails({ bookDetailErrors: [error.message] });
          }
        }),
      );
      // Games: load IGDB metadata, series entries, and console exclusives.
    } else if (resolvedType === "game") {
      const gameSlug =
        item.id ||
        item.slug ||
        itemName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      pendingRequests.push(
        igdbFetch(`/games/${encodeURIComponent(gameSlug)}`)
          .then((game) => {
            if (!isMounted || !game?.id) return;
            updateExtraDetails({
              tags: (game.tags || []).map((t) =>
                typeof t === "string" ? t : t.name,
              ),
              gameGenres: (game.genres || []).map((genre) => genre.name),
              bio: game.description_raw
                ? game.description_raw
                    .replace(/<a\b[^>]*>(.*?)<\/a>/gi, "")
                    .trim()
                : null,
              developers:
                game.developers?.map((d) => d.name).join(", ") || null,
              esrbRating: game.esrb_rating?.name || null,
              userRating: game.rating ? `${game.rating}/5` : null,
            });
          })
          .catch((err) => console.error("Error fetching game info:", err)),
      );
      if (item.id !== undefined && item.id !== null) {
        // Fetch related entries separately from IGDB's metadata for the selected game.
        pendingRequests.push(
          fetchGameSeriesResults(item.id, itemName)
            .then((seriesGames) => updateExtraDetails({ seriesGames }))
            .catch((err) => console.error("Error fetching game series:", err)),
        );
      }
    } else if (resolvedType === "console") {
      // Use every platform ID in the family (for example, all PlayStation generations).
      const platformIds = item.platformIds || (item.id ? [item.id] : []);
      pendingRequests.push(
        fetchPopularConsoleExclusives(platformIds)
          .then((exclusiveGames) => updateExtraDetails({ exclusiveGames }))
          .catch((err) =>
            console.error("Error fetching console exclusive games:", err),
          ),
      );
      // Wikipedia provides descriptions for genre cards.
    } else if (["genre", "tag", "category"].includes(resolvedType)) {
      const genreDescription =
        musicGenreDescriptions[normalizeMusicName(itemName)];
      if (genreDescription) {
        updateExtraDetails({ bio: genreDescription });
      } else {
        const genreAlias = {
          rb: "Rhythm and blues",
        }[normalizeMusicName(itemName)];
        const wikiGenreName = genreAlias || itemName;
        pendingRequests.push(
          withLoggedFallback(
            fetchWikipediaSummary(
              genreAlias ? wikiGenreName : `${wikiGenreName} music`,
              wikiGenreName,
            ),
            "Error fetching genre description:",
            {},
          ).then((details) => updateExtraDetails(details)),
        );
      }
      // Music: load song credits and metadata before the album and artist branches.
    } else if (resolvedType === "song") {
      const artistName = item.artist || item.artistName || item.subtitle || "";
      const noSongCredits = {
        writers: [],
        composers: [],
        lyricists: [],
        producers: [],
        labels: [],
        creditsSourceUrl: "",
      };
      pendingRequests.push(
        Promise.all([
          (async () => {
            const lookupTracks = item.trackId
              ? await withLoggedFallback(
                  lookupItunes(item.trackId, "song", { limit: 1 }),
                  "Error fetching song metadata from iTunes:",
                  [],
                )
              : [];
            const lookupTrack = lookupTracks.find(
              (candidate) => candidate.wrapperType === "track",
            );
            if (
              lookupTrack?.releaseDate &&
              (lookupTrack.previewUrl || item.previewUrl)
            ) {
              return lookupTrack;
            }

            const searchTracks = artistName
              ? await withLoggedFallback(
                  searchItunes("song", `${itemName} ${artistName}`),
                  "Error searching iTunes for song metadata:",
                  [],
                )
              : [];
            const normalizedTitle = normalizeMusicName(
              parseTrackCredits(itemName).title,
            );
            const searchTrack = searchTracks.find(
              (candidate) =>
                candidate.wrapperType === "track" &&
                normalizeMusicName(
                  parseTrackCredits(candidate.trackName).title,
                ) === normalizedTitle &&
                matchesArtistCredit(candidate.artistName, artistName),
            );

            const matchedTrack = lookupTrack || searchTrack;
            if (!matchedTrack) return null;
            let releaseDate =
              lookupTrack?.releaseDate || searchTrack?.releaseDate || null;
            const collectionId = matchedTrack.collectionId || item.collectionId;
            if (!releaseDate && collectionId) {
              const collectionRecords = await withLoggedFallback(
                lookupItunes(collectionId, "song", { limit: 1 }),
                "Error fetching song album release date from iTunes:",
                [],
              );
              releaseDate =
                collectionRecords.find(
                  (candidate) => candidate.wrapperType === "collection",
                )?.releaseDate || null;
            }

            return {
              ...matchedTrack,
              releaseDate,
              previewUrl: lookupTrack?.previewUrl || searchTrack?.previewUrl,
            };
          })(),
          artistName
            ? withLoggedFallback(
                fetchMusicBrainzRecordingCredits(
                  itemName,
                  artistName,
                  item.collectionName || item.album || "",
                  item.country || "",
                ),
                "Error fetching song credits from MusicBrainz:",
                noSongCredits,
              )
            : Promise.resolve(noSongCredits),
        ]).then(([track, credits]) => {
          if (!isMounted) return;
          const genres =
            item.genres?.length > 0
              ? item.genres
              : track?.primaryGenreName || item.primaryGenreName
                ? [track?.primaryGenreName || item.primaryGenreName]
                : [];
          const collectionName =
            item.collectionName || track?.collectionName || item.album;
          const collectionType = track?.collectionType || item.collectionType;
          const albumType = track?.albumType || item.albumType;
          const collectionViewUrl =
            item.collectionViewUrl || track?.collectionViewUrl || "";
          updateExtraDetails({
            tags: genres,
            collectionName,
            collectionArtistName:
              item.collectionArtistName || track?.collectionArtistName || "",
            collectionType,
            albumType,
            trackCount: Number(item.trackCount || track?.trackCount) || null,
            collectionViewUrl,
            isSingleRelease: isSingleMusicRelease({
              collectionName,
              collectionType,
              albumType,
            }),
            releaseDate:
              item.releaseDate || track?.releaseDate || item.released || null,
            length:
              item.length ||
              formatTrackDuration(item.durationMs || track?.trackTimeMillis),
            previewUrl: item.previewUrl || track?.previewUrl || "",
            ...credits,
          });
        }),
      );
    } else if (resolvedType === "album" || resolvedType === "music") {
      const creatorName = item.creator || item.artist || item.subtitle || "";
      const searchTerm = `${creatorName} ${itemName}`.trim();
      pendingRequests.push(
        Promise.all([
          item.collectionId
            ? Promise.resolve([])
            : withLoggedFallback(
                searchItunes("album", searchTerm),
                "Error fetching album metadata:",
                [],
              ),
          withLoggedFallback(
            fetchWikipediaAlbumSummary(itemName, creatorName),
            "Error fetching album description:",
            {},
          ),
        ]).then(async ([albums, wikiDetails]) => {
          if (!isMounted) return;
          const normalizedTitle = normalizeMusicName(itemName);
          const normalizedArtist = normalizeMusicName(creatorName);
          const album = albums.find((candidate) => {
            const candidateTitle = normalizeMusicName(candidate.collectionName);
            const titleMatches =
              candidateTitle === normalizedTitle ||
              candidateTitle.startsWith(normalizedTitle) ||
              normalizedTitle.startsWith(candidateTitle);
            return (
              titleMatches &&
              (!normalizedArtist ||
                matchesArtist(candidate.artistName, creatorName))
            );
          });
          let spotifyToken = null;
          let spotifyAlbum = item.spotifyAlbumId
            ? {
                albumId: item.spotifyAlbumId,
                trackCount: Number(item.trackCount) || null,
                releaseDate: item.releaseDate || null,
                genres: item.genres || [],
              }
            : null;
          let spotifyLookupAttempted = Boolean(spotifyAlbum?.albumId);
          const hasAlbumIdentity = Boolean(
            item.collectionId || album?.collectionId || spotifyAlbum?.albumId,
          );
          const hasTrackCount = Boolean(
            Number(album?.trackCount) ||
            Number(item.trackCount) ||
            Number(spotifyAlbum?.trackCount),
          );
          const hasGenre = Boolean(
            album?.primaryGenreName ||
            item.primaryGenreName ||
            item.genres?.length ||
            item.tags?.length ||
            spotifyAlbum?.genres?.length,
          );
          if (!hasAlbumIdentity || !hasTrackCount || !hasGenre) {
            spotifyToken = await withLoggedFallback(
              getSpotifyAccessToken(),
              "Error fetching Spotify access token:",
              null,
            );
            if (spotifyToken && !spotifyLookupAttempted) {
              spotifyLookupAttempted = true;
              spotifyAlbum = await withLoggedFallback(
                searchSpotifyItem("album", itemName, creatorName, spotifyToken),
                "Error fetching Spotify album metadata:",
                {},
              );
            }
          }
          const itunesCollectionId = item.collectionId || album?.collectionId;
          const itunesTracks = itunesCollectionId
            ? await withLoggedFallback(
                lookupItunes(itunesCollectionId, "song", { limit: 200 }),
                "Error fetching album tracklist from iTunes:",
                [],
              )
            : [];
          const itunesTrackRecords = itunesTracks.filter(
            (track) => track.wrapperType === "track",
          );
          let tracklist = itunesTrackRecords
            .filter((track) => isOfficialAlbumTrack(track, creatorName))
            .map((track) => getAlbumTrack(track, creatorName));
          const expectedTrackCount =
            Number(album?.trackCount) ||
            Number(item.trackCount) ||
            Number(spotifyAlbum?.trackCount) ||
            0;
          if (
            !itunesTrackRecords.length ||
            (expectedTrackCount > 0 &&
              itunesTrackRecords.length < expectedTrackCount)
          ) {
            if (!spotifyToken) {
              spotifyToken = await withLoggedFallback(
                getSpotifyAccessToken(),
                "Error fetching Spotify access token:",
                null,
              );
            }
            if (spotifyToken && !spotifyLookupAttempted) {
              spotifyLookupAttempted = true;
              spotifyAlbum = await withLoggedFallback(
                searchSpotifyItem("album", itemName, creatorName, spotifyToken),
                "Error fetching Spotify album metadata:",
                {},
              );
            }
            if (spotifyToken && spotifyAlbum?.albumId) {
              const spotifyTracks = await withLoggedFallback(
                fetchSpotifyAlbumTracks(spotifyAlbum.albumId, spotifyToken),
                "Error fetching album tracklist from Spotify:",
                [],
              );
              if (spotifyTracks.length > itunesTrackRecords.length) {
                tracklist = spotifyTracks
                  .filter((track) => isOfficialAlbumTrack(track, creatorName))
                  .map((track) => getAlbumTrack(track, creatorName));
              }
            }
          }
          let artistRecord = null;
          if (
            creatorName &&
            !album?.primaryGenreName &&
            !spotifyAlbum?.genres?.length &&
            !item.primaryGenreName &&
            !item.genres?.length &&
            !item.tags?.length
          ) {
            const artists = await withLoggedFallback(
              searchItunes("musicArtist", creatorName),
              "Error fetching iTunes artist genre:",
              [],
            );
            artistRecord = artists.find((candidate) =>
              matchesArtist(candidate.artistName, creatorName),
            );
          }
          const itemGenres =
            item.genres?.length > 0
              ? item.genres
              : item.tags?.length > 0
                ? item.tags
                : item.primaryGenreName
                  ? [item.primaryGenreName]
                  : [];
          const trackCount =
            Number(album?.trackCount) ||
            spotifyAlbum?.trackCount ||
            Number(item.trackCount) ||
            null;
          const genres = album?.primaryGenreName
            ? [album.primaryGenreName]
            : spotifyAlbum?.genres?.length > 0
              ? spotifyAlbum.genres
              : artistRecord?.primaryGenreName
                ? [artistRecord.primaryGenreName]
                : itemGenres;

          updateExtraDetails({
            tags: genres,
            collectionViewUrl:
              item.collectionViewUrl ||
              album?.collectionViewUrl ||
              itunesTrackRecords[0]?.collectionViewUrl ||
              "",
            releaseDate:
              album?.releaseDate?.slice(0, 10) ||
              spotifyAlbum?.releaseDate ||
              item.releaseDate ||
              null,
            itemCount: trackCount
              ? `${trackCount} tracks`
              : item.itemCount || null,
            tracklist,
            ...wikiDetails,
          });
        }),
      );
      pendingRequests.push(
        withLoggedFallback(
          fetchMusicBrainzAlbumLabels(
            itemName,
            creatorName,
            item.country || "",
          ),
          "Error fetching album labels from MusicBrainz:",
          [],
        ).then((labels) => updateExtraDetails({ labels })),
      );
      // iTunes supplies artist genres and popular tracks/albums; Wikipedia supplies the bio.
    } else if (resolvedType === "artist") {
      const artistLookupName = item.itunesArtistName || itemName;
      if (item.artistNameAmbiguous && item.artistId) {
        pendingRequests.push(
          (async () => {
            try {
              const details =
                item.verifiedArtistDetails ||
                (await fetchVerifiedArtistDetails(item.artistId, {
                  signal: artistController.signal,
                }));
              if (!details) return;
              updateExtraDetails({
                ...details,
                artistIdentityVerified: true,
                verifiedArtistImage: details.imageUrl,
              });
            } catch (error) {
              if (error?.name !== "AbortError") {
                console.warn(
                  `Could not verify the linked profile for "${artistLookupName}":`,
                  error,
                );
              }
            }
          })(),
        );
      } else if (!item.artistNameAmbiguous) {
        pendingRequests.push(
          withLoggedFallback(
            fetchWikipediaArtistSummary(formatArtistDisplayName(itemName)),
            "Error fetching artist description:",
            {},
          ).then((details) => updateExtraDetails(details)),
          withLoggedFallback(
            fetchMusicBrainzArtistLabels(formatArtistDisplayName(itemName)),
            "Error fetching artist labels from MusicBrainz:",
            [],
          ).then((labels) => updateExtraDetails({ labels })),
        );
      }
      pendingRequests.push(
        (async () => {
          if (item.artistNameAmbiguous && !item.artistId) {
            updateExtraDetails({ artistCatalogStatus: "unverified" });
            return;
          }
          let artists;
          try {
            artists = item.artistId
              ? Promise.resolve([
                  {
                    artistId: item.artistId,
                    artistName: artistLookupName,
                    primaryGenreName: item.primaryGenreName,
                  },
                ])
              : searchItunes("musicArtist", artistLookupName);
            artists = await artists;
          } catch (error) {
            console.error("Error fetching artist metadata:", error);
            updateExtraDetails({ artistCatalogStatus: "error" });
            return;
          }
          if (!isMounted) return;
          const matchingArtists = artists.filter((candidate) =>
            matchesArtist(candidate.artistName, artistLookupName),
          );
          if (matchingArtists.length > 1) {
            console.warn(
              `Multiple iTunes artists match "${artistLookupName}"; select a specific artist to see their releases.`,
            );
          }
          const artist =
            matchingArtists.length === 1 ? matchingArtists[0] : null;
          if (!artist?.artistId) {
            updateExtraDetails({
              artistCatalogStatus:
                matchingArtists.length > 1 ? "ambiguous" : "not-found",
            });
            return;
          }
          updateExtraDetails({ artistCatalogStatus: "" });
          const catalogFailures = new Set();
          const loadArtistCatalog = (request, kind) =>
            request.catch((error) => {
              console.error(`Error fetching artist ${kind}:`, error);
              catalogFailures.add(kind);
              return [];
            });
          const [artistSongs, artistAlbums] = await Promise.all([
            loadArtistCatalog(
              lookupItunes(artist.artistId, "song", { limit: 200 }),
              "tracks",
            ),
            loadArtistCatalog(
              lookupItunes(artist.artistId, "album", { limit: 200 }),
              "albums",
            ),
          ]);
          const listedSongs = artistSongs.filter(
            (track) => track.wrapperType === "track",
          );
          const listedAlbums = artistAlbums.filter(
            (album) => album.wrapperType === "collection",
          );
          const [searchedSongs, searchedAlbums] =
            listedSongs.length && listedAlbums.length
              ? [[], []]
              : await Promise.all([
                  listedSongs.length
                    ? Promise.resolve([])
                    : loadArtistCatalog(
                        searchItunes("song", artistLookupName, "artistTerm"),
                        "tracks",
                      ),
                  listedAlbums.length
                    ? Promise.resolve([])
                    : loadArtistCatalog(
                        searchItunes("album", artistLookupName, "artistTerm"),
                        "albums",
                      ),
                ]);
          const songs = listedSongs.length
            ? listedSongs
            : searchedSongs.filter(
                (track) =>
                  matchesArtistCredit(track.artistName, artistLookupName) &&
                  artist?.artistId &&
                  String(track.artistId) === String(artist.artistId),
              );
          const albums = listedAlbums.length
            ? listedAlbums
            : searchedAlbums.filter(
                (album) =>
                  matchesArtistCredit(album.artistName, artistLookupName) &&
                  artist?.artistId &&
                  String(album.artistId) === String(artist.artistId),
              );
          const seenTracks = new Set();
          const topTracks = songs
            .filter((track) =>
              matchesArtistCredit(track.artistName, artistLookupName),
            )
            .filter((track) => !isNonStandardAlbumTitle(track.collectionName))
            .filter((track) => {
              const key = normalizeMusicName(track.trackName);
              if (seenTracks.has(key)) return false;
              seenTracks.add(key);
              return true;
            })
            .slice(0, 5)
            .map((track) => ({
              id: track.trackId,
              type: "song",
              name: track.trackName,
              trackId: track.trackId,
              collectionId: track.collectionId,
              collectionName: track.collectionName,
              collectionArtistName: track.collectionArtistName,
              collectionType: track.collectionType,
              albumType: track.albumType,
              trackCount: track.trackCount,
              artistName: track.artistName,
              imageUrl: track.artworkUrl100 || "",
              releaseDate: track.releaseDate,
              primaryGenreName: track.primaryGenreName,
              country: track.country,
              durationMs: track.trackTimeMillis,
              length: formatTrackDuration(track.trackTimeMillis),
              isExplicit: track.trackExplicitness === "explicit" ? true : null,
              externalUrl: track.trackViewUrl,
            }));
          const uniqueAlbums = new Map();
          albums
            .filter(
              (album) =>
                matchesArtistCredit(album.artistName, artistLookupName) &&
                Number(album.trackCount) > 1 &&
                !isNonStandardAlbumTitle(album.collectionName),
            )
            .forEach((album) => {
              const baseTitle = getAlbumEditionBaseTitle(album.collectionName);
              const key = normalizeMusicName(baseTitle);
              const previous = uniqueAlbums.get(key);
              const isStandardEdition =
                normalizeMusicName(album.collectionName) ===
                normalizeMusicName(baseTitle);
              const previousIsStandardEdition =
                previous &&
                normalizeMusicName(previous.collectionName) ===
                  normalizeMusicName(
                    getAlbumEditionBaseTitle(previous.collectionName),
                  );
              if (
                !previous ||
                (isStandardEdition && !previousIsStandardEdition)
              ) {
                uniqueAlbums.set(key, album);
              }
            });
          const topAlbums = [...uniqueAlbums.values()]
            .slice(0, 5)
            .map((album) => ({
              id: album.collectionId,
              type: "album",
              name: album.collectionName,
              collectionId: album.collectionId,
              collectionName: album.collectionName,
              collectionArtistName: album.artistName,
              collectionType: album.collectionType,
              trackCount: Number(album.trackCount) || null,
              releaseDate: album.releaseDate || null,
              artist: album.artistName,
              artistName: album.artistName,
              primaryGenreName: album.primaryGenreName || null,
              genres: album.primaryGenreName ? [album.primaryGenreName] : [],
              imageUrl: album.artworkUrl100 || "",
              collectionViewUrl: album.collectionViewUrl || "",
              externalUrl: album.collectionViewUrl,
            }));

          updateExtraDetails({
            tags: artist?.primaryGenreName ? [artist.primaryGenreName] : [],
            topTracks,
            topAlbums,
            artistCatalogStatus:
              (catalogFailures.has("tracks") && !topTracks.length) ||
              (catalogFailures.has("albums") && !topAlbums.length)
                ? "error"
                : !topTracks.length && !topAlbums.length
                  ? "empty"
                  : "",
          });
        })(),
      );
    }

    Promise.allSettled(pendingRequests).then((results) => {
      results.forEach((result) => {
        if (result.status === "rejected" && result.reason?.name !== "AbortError") {
          console.error("Error loading full-card content:", result.reason);
        }
      });
      if (isMounted) {
        setLoadedItemIdentity(loadIdentity);
      }
    });

    return () => {
      isMounted = false;
      bookController.abort();
      artistController.abort();
    };
  }, [item, itemIdentity, loadIdentity]);

  if (!item) return null;
  const currentExtraDetails =
    extraDetails?.itemIdentity === itemIdentity ? extraDetails : null;
  const isLoading = loadedItemIdentity !== loadIdentity;

  // Preserve fields already on the item while letting fetched values fill in gaps.
  // Featured lists default to empty until this item's own requests finish.
  return {
    displayItem: {
      ...item,
      ...(currentExtraDetails?.bookAuthorResolved || {}),
      ...(currentExtraDetails?.bookAuthorInfo || {}),
      imageUrl:
        currentExtraDetails?.verifiedArtistImage &&
        (!item.imageUrl || item.imageUrl === getFallbackItemImage(item))
          ? currentExtraDetails.verifiedArtistImage
          : item.imageUrl,
      bookAuthorMatches: currentExtraDetails?.bookAuthorMatches || [],
      bookAuthorWorks: currentExtraDetails?.bookAuthorWorks || [],
      bookAuthors: currentExtraDetails?.bookAuthors || [],
      bookGenrePreview: currentExtraDetails?.bookGenrePreview || [],
      bookSeriesPreview: currentExtraDetails?.bookSeriesPreview || [],
      bookSeries: currentExtraDetails?.bookSeries || { name: "", books: [] },
      bookEdition: currentExtraDetails?.bookEdition || null,
      mangaDetails: currentExtraDetails?.mangaDetails || null,
      bookDetailErrors: currentExtraDetails?.bookDetailErrors || [],
      author:
        item.author ||
        currentExtraDetails?.bookAuthors
          ?.map((author) => author.name)
          .join(", "),
      genres:
        item.type === "game" && currentExtraDetails?.gameGenres?.length
          ? currentExtraDetails.gameGenres
          : item.type !== "game" && currentExtraDetails?.tags?.length > 0
            ? currentExtraDetails.tags
            : item.genres,
      tags:
        currentExtraDetails?.tags?.length > 0
          ? currentExtraDetails.tags
          : item.tags,
      followers: currentExtraDetails?.followers || item.followers,
      metricsCount: currentExtraDetails?.metricsCount || item.metricsCount,
      bio:
        currentExtraDetails?.bookAuthorInfo?.bio ||
        currentExtraDetails?.bookDescription ||
        currentExtraDetails?.bio ||
        item.summary ||
        item.description ||
        item.bio,
      bioSourceUrl: currentExtraDetails?.bioSourceUrl || item.bioSourceUrl,
      bioSourceLabel:
        currentExtraDetails?.bioSourceLabel || item.bioSourceLabel,
      topTracks: currentExtraDetails?.topTracks || [],
      topAlbums: currentExtraDetails?.topAlbums || [],
      artistCatalogStatus: currentExtraDetails?.artistCatalogStatus || "",
      artistIdentityVerified:
        currentExtraDetails?.artistIdentityVerified ||
        item.artistIdentityVerified,
      seriesGames: currentExtraDetails?.seriesGames || [],
      exclusiveGames: currentExtraDetails?.exclusiveGames || [],
      itemCount: currentExtraDetails?.itemCount || item.itemCount,
      tracklist: currentExtraDetails?.tracklist || [],
      length: currentExtraDetails?.length || item.length,
      releaseDate: currentExtraDetails?.releaseDate || item.releaseDate,
      trackCount: currentExtraDetails?.trackCount || item.trackCount,
      collectionArtistName:
        currentExtraDetails?.collectionArtistName || item.collectionArtistName,
      collectionType:
        currentExtraDetails?.collectionType || item.collectionType,
      albumType: currentExtraDetails?.albumType || item.albumType,
      previewUrl: currentExtraDetails?.previewUrl || item.previewUrl,
      primaryGenreName: currentExtraDetails?.tags?.[0] || item.primaryGenreName,
      collectionName:
        currentExtraDetails?.collectionName ||
        item.collectionName ||
        item.album,
      collectionViewUrl:
        currentExtraDetails?.collectionViewUrl ||
        item.collectionViewUrl ||
        item.album?.collectionViewUrl,
      isSingleRelease:
        currentExtraDetails?.isSingleRelease ??
        item.isSingleRelease ??
        isSingleMusicRelease(item),
      writers:
        currentExtraDetails?.writers?.length > 0
          ? currentExtraDetails.writers
          : item.writers || [],
      composers:
        currentExtraDetails?.composers?.length > 0
          ? currentExtraDetails.composers
          : item.composers || [],
      lyricists:
        currentExtraDetails?.lyricists?.length > 0
          ? currentExtraDetails.lyricists
          : item.lyricists || [],
      producers:
        currentExtraDetails?.producers?.length > 0
          ? currentExtraDetails.producers
          : item.producers || [],
      labels:
        currentExtraDetails?.labels?.length > 0
          ? currentExtraDetails.labels
          : item.labels || [],
      creditsSourceUrl:
        currentExtraDetails?.creditsSourceUrl || item.creditsSourceUrl,
      developers:
        currentExtraDetails?.developers || item.developers || item.developer,
      rating: currentExtraDetails?.userRating || item.rating,
      esrbRating: currentExtraDetails?.esrbRating || item.esrbRating,
    },
    isLoading,
  };
}
