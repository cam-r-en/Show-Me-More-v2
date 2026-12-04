import { useState, useEffect } from "react";
import {
  fetchGameSeriesResults,
  fetchPopularConsoleExclusives,
} from "../itemResults/gameResults.js";
import { getSpotifyAccessToken } from "../homeAPI.js";
import {
  fetchSpotifyAlbumTracks,
  fetchWikipediaArtistSummary,
  fetchWikipediaSummary,
  lookupItunes,
  searchItunes as searchItunesPage,
  searchSpotifyItem,
} from "./mediaAPI.js";
import {
  isNonStandardAlbumTitle,
  normalizeMusicName,
  parseTrackCredits,
  splitArtistCredits,
} from "./utility.js";

const RAWG_API_KEY = import.meta.env.VITE_RAWG_API_KEY;

// Keep umbrella-genre descriptions broad when Wikipedia search resolves to a narrower genre.
const musicGenreDescriptions = {
  alternative:
    "Alternative is a broad umbrella for music that sits outside or challenges mainstream conventions. It spans distinct styles, including indie and alternative rock, alternative hip-hop, and alternative R&B, rather than describing one single sound.",
  metal:
    "Metal, or heavy metal, is a rock genre known for amplified distortion, heavy guitar riffs, forceful rhythms, and powerful vocals. Its many subgenres range from traditional heavy metal and thrash to doom and death metal.",
};

async function searchItunes(entity, term, attribute) {
  const { items } = await searchItunesPage(entity, term, {
    attribute,
  });
  return items;
}

function withLoggedFallback(promise, message, fallback) {
  return promise.catch((error) => {
    console.error(message, error);
    return fallback;
  });
}

function matchesArtist(candidateArtist, selectedArtist) {
  return normalizeMusicName(candidateArtist) === normalizeMusicName(selectedArtist);
}

function matchesArtistCredit(artistCredit, selectedArtist) {
  if (matchesArtist(artistCredit, selectedArtist)) return true;
  return splitArtistCredits(artistCredit).some((artistName) =>
    matchesArtist(artistName, selectedArtist),
  );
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
        )}`.replace(/^\s*(?:,|&|\/|\band\b)\s*|\s*(?:,|&|\/|\band\b)\s*$/gi, "");
  const creditedArtists = Array.isArray(track.artists)
    ? track.artists
        .map((artist) =>
          typeof artist === "string" ? artist : artist?.name || "",
        )
        .filter(
          (artist) => artist && !matchesArtist(artist, albumArtist),
        )
    : matchesArtist(artistCredit, albumArtist)
      ? []
      : splitArtistCredits(artistCreditWithoutAlbumArtist);

  for (const artist of creditedArtists) {
    if (
      !featuredArtists.some(
        (featuredArtist) => matchesArtist(featuredArtist, artist),
      )
    ) {
      featuredArtists.push(artist);
    }
  }

  return {
    name: parsedCredits.title,
    externalUrl:
      track.trackViewUrl ||
      track.externalUrl ||
      track.external_urls?.spotify ||
      "",
    durationMs: Number(track.trackTimeMillis || track.durationMs) || null,
    featuredArtists,
  };
}

// Load provider-specific details for the selected item, then return one
// display-ready object that the modal can render consistently.
export function useItemDetails(item) {
  const [extraDetails, setExtraDetails] = useState(null);
  const [loadedItemIdentity, setLoadedItemIdentity] = useState(null);
  // Tag fetched data with the selected item so an old request cannot leak into a new modal.
  const itemIdentity = item
    ? `${item.type || item.mediaType || ""}:${item.id ?? item.slug ?? item.name ?? item.title}`
    : null;

  useEffect(() => {
    // Prevent an older request from updating state after the item changes or modal closes.
    let isMounted = true;
    if (!item) return;
    const pendingRequests = [];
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
      else if (item.background_image || item.added !== undefined || item.slug) resolvedType = "game";
      else if (item.summary || (!item.listeners && !item.playcount)) resolvedType = "genre";
      else resolvedType = "artist";
    }

    // RAWG is the source of detailed game metadata.
    if (resolvedType === "game") {
      const gameSlug = item.slug || itemName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      pendingRequests.push(
        fetch(`https://api.rawg.io/api/games/${encodeURIComponent(gameSlug)}?key=${RAWG_API_KEY}`)
          .then((res) => res.json())
          .then((game) => {
            if (!isMounted || !game?.id) return;
            updateExtraDetails({
              tags: (game.tags || []).map((t) => (typeof t === "string" ? t : t.name)),
              followers: game.added ? `${Number(game.added).toLocaleString()} players` : null,
              bio: game.description_raw ? game.description_raw.replace(/<a\b[^>]*>(.*?)<\/a>/gi, "").trim() : null,
              developers: game.developers?.map((d) => d.name).join(", ") || null,
              esrbRating: game.esrb_rating?.name || null,
              userRating: game.rating ? `${game.rating}/5` : null,
            });
          })
          .catch((err) => console.error("Error fetching game info:", err)),
      );
      if (item.id !== undefined && item.id !== null) {
        // Fetch related entries separately from RAWG's metadata for the selected game.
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
    // iTunes supplies album metadata; Wikipedia supplies a linked description.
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
            fetchWikipediaSummary(searchTerm, itemName, creatorName),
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
        if (
          !hasAlbumIdentity ||
          !hasTrackCount ||
          !hasGenre
        ) {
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
        let tracklist = itunesTracks
          .filter((track) => track.wrapperType === "track")
          .map((track) => getAlbumTrack(track, creatorName));
        if (!tracklist.length) {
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
            tracklist = spotifyTracks.map((track) =>
              getAlbumTrack(track, creatorName),
            );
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
    // iTunes supplies artist genres and popular tracks/albums; Wikipedia supplies the bio.
    } else if (resolvedType === "artist") {
      pendingRequests.push(
        Promise.all([
          withLoggedFallback(
            searchItunes("musicArtist", itemName),
            "Error fetching artist metadata:",
            [],
          ),
          withLoggedFallback(
            fetchWikipediaArtistSummary(itemName),
            "Error fetching artist description:",
            {},
          ),
        ]).then(async ([artists, wikiDetails]) => {
        if (!isMounted) return;
        const artist =
          artists.find((candidate) =>
            matchesArtist(candidate.artistName, itemName),
          ) || artists[0];
        const [artistSongs, artistAlbums] = await Promise.all([
          artist?.artistId
            ? withLoggedFallback(
                lookupItunes(artist.artistId, "song", { limit: 200 }),
                "Error looking up artist tracks:",
                [],
              )
            : Promise.resolve([]),
          artist?.artistId
            ? withLoggedFallback(
                lookupItunes(artist.artistId, "album", { limit: 200 }),
                "Error looking up artist albums:",
                [],
              )
            : Promise.resolve([]),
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
                  : withLoggedFallback(
                      searchItunes("song", itemName, "artistTerm"),
                      "Error fetching artist tracks:",
                      [],
                    ),
                listedAlbums.length
                  ? Promise.resolve([])
                  : withLoggedFallback(
                      searchItunes("album", itemName, "artistTerm"),
                      "Error fetching artist albums:",
                      [],
                    ),
              ]);
        const songs = listedSongs.length
          ? listedSongs
          : searchedSongs.filter((track) =>
              matchesArtistCredit(track.artistName, itemName),
            );
        const albums = listedAlbums.length
          ? listedAlbums
          : searchedAlbums.filter((album) =>
              matchesArtistCredit(album.artistName, itemName),
            );
        const seenTracks = new Set();
        const topTracks = songs
          .filter((track) =>
            matchesArtistCredit(track.artistName, itemName),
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
            name: track.trackName,
            imageUrl: track.artworkUrl100 || "",
            externalUrl: track.trackViewUrl,
          }));
        const uniqueAlbums = new Map();
        albums
          .filter(
            (album) =>
              matchesArtistCredit(album.artistName, itemName) &&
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
            if (!previous || (isStandardEdition && !previousIsStandardEdition)) {
              uniqueAlbums.set(key, album);
            }
          });
        const topAlbums = [...uniqueAlbums.values()]
          .slice(0, 5)
          .map((album) => ({
            name: album.collectionName,
            imageUrl: album.artworkUrl100 || "",
            externalUrl: album.collectionViewUrl,
          }));

        updateExtraDetails({
          tags: artist?.primaryGenreName ? [artist.primaryGenreName] : [],
          topTracks,
          topAlbums,
          ...wikiDetails,
        });
        }),
      );
    }

    Promise.allSettled(pendingRequests).then((results) => {
      results.forEach((result) => {
        if (result.status === "rejected") {
          console.error("Error loading full-card content:", result.reason);
        }
      });
      if (isMounted) {
        setLoadedItemIdentity(itemIdentity);
      }
    });

    return () => {
      isMounted = false;
    };
  }, [item, itemIdentity]);

  if (!item) return null;
  const currentExtraDetails =
    extraDetails?.itemIdentity === itemIdentity ? extraDetails : null;
  const isLoading = loadedItemIdentity !== itemIdentity;

  // Preserve fields already on the item while letting fetched values fill in gaps.
  // Featured lists default to empty until this item's own requests finish.
  return {
    displayItem: {
      ...item,
      genres: currentExtraDetails?.tags?.length > 0 ? currentExtraDetails.tags : item.genres,
      tags: currentExtraDetails?.tags?.length > 0 ? currentExtraDetails.tags : item.tags,
      followers: currentExtraDetails?.followers || item.followers,
      metricsCount: currentExtraDetails?.metricsCount || item.metricsCount,
      bio: currentExtraDetails?.bio || item.summary || item.description || item.bio,
      bioSourceUrl: currentExtraDetails?.bioSourceUrl || item.bioSourceUrl,
      topTracks: currentExtraDetails?.topTracks || [],
      topAlbums: currentExtraDetails?.topAlbums || [],
      seriesGames: currentExtraDetails?.seriesGames || [],
      exclusiveGames: currentExtraDetails?.exclusiveGames || [],
      itemCount: currentExtraDetails?.itemCount || item.itemCount,
      tracklist: currentExtraDetails?.tracklist || [],
      length: currentExtraDetails?.length || item.length,
      releaseDate: currentExtraDetails?.releaseDate || item.releaseDate,
      developers: currentExtraDetails?.developers || item.developers || item.developer,
      rating: currentExtraDetails?.userRating || item.rating,
      esrbRating: currentExtraDetails?.esrbRating || item.esrbRating,
    },
    isLoading,
  };
}