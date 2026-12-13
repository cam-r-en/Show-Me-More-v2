import {
  fetchDeezerArtistImage,
  fetchWikipediaArtistSummary,
  lookupItunes,
  searchItunes,
  searchSpotifyItem,
} from "../fullCard/music/mediaAPI.js";
import { cachedPublicResponse } from "../catalogCache.js";
import { fetchAppleCatalog } from "../fullCard/music/appleCatalog.js";
import {
  ARTIST_ALIASES,
  FEATURED_CHART_SIZE,
  HOME_MUSIC_ALBUMS,
  HOME_MUSIC_ARTISTS,
  HOME_MUSIC_GENRES,
  RECENT_RELEASE_DAYS,
} from "./homeMusicData.js";
import {
  FALLBACK_ALBUM_IMAGE,
  FALLBACK_ARTIST_IMAGE,
  FEATURED_ITEM_COUNT,
  createHomeItem,
  formatGenreName,
  getCustomImage,
} from "./homeShared.js";

const SPOTIFY_CLIENT_ID = import.meta.env.VITE_SPOTIFY_CLIENT_ID;
const SPOTIFY_CLIENT_SECRET = import.meta.env.VITE_SPOTIFY_CLIENT_SECRET;

export function formatArtistDisplayName(name) {
  const normalizedName = name
    ?.toLowerCase()
    .replace(/ÿ/g, "y")
    .replace(/[^a-z0-9]/g, "");
  if (normalizedName && ARTIST_ALIASES[normalizedName]) {
    return ARTIST_ALIASES[normalizedName];
  }
  return name;
}

function normalizeArtistName(name) {
  return name?.toLowerCase().replace(/[^a-z0-9]/g, "") || "";
}

const spotifyArtistIdentityCache = new Map();

// Get Spotify Token
export async function getSpotifyAccessToken() {
  if (!SPOTIFY_CLIENT_ID || !SPOTIFY_CLIENT_SECRET) return null;
  try {
    const res = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization:
          "Basic " + btoa(`${SPOTIFY_CLIENT_ID}:${SPOTIFY_CLIENT_SECRET}`),
      },
      body: "grant_type=client_credentials",
    });
    const data = await res.json();
    return data.access_token;
  } catch {
    return null;
  }
}

export async function resolveSpotifyArtistIdentity(artistName, token) {
  if (!artistName || !token) return null;

  const cacheKey = normalizeArtistName(artistName);
  if (!spotifyArtistIdentityCache.has(cacheKey)) {
    const request = (async () => {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);
      try {
        const params = new URLSearchParams({
          q: artistName,
          type: "artist",
          limit: "10",
        });
        const url = `https://api.spotify.com/v1/search?${params.toString()}`;
        const response = await cachedPublicResponse(
          url,
          () =>
            fetch(url, {
              headers: { Authorization: `Bearer ${token}` },
              signal: controller.signal,
            }),
          controller.signal,
        );
        if (!response.ok) {
          spotifyArtistIdentityCache.delete(cacheKey);
          console.warn(
            `Spotify artist identity search failed for "${artistName}": ${response.status}`,
          );
          return null;
        }

        const candidates = (await response.json()).artists?.items || [];
        const normalizedName = normalizeArtistName(artistName);
        const exactCandidate = candidates.find(
          (candidate) => normalizeArtistName(candidate.name) === normalizedName,
        );
        if (!exactCandidate) return null;
        return {
          id: exactCandidate.id,
          name: exactCandidate.name,
          imageUrl: exactCandidate.images?.[0]?.url || "",
        };
      } catch (error) {
        spotifyArtistIdentityCache.delete(cacheKey);
        console.warn(
          `Spotify artist identity search failed for "${artistName}":`,
          error,
        );
        return null;
      } finally {
        clearTimeout(timeoutId);
      }
    })();
    spotifyArtistIdentityCache.set(cacheKey, request);
  }

  return spotifyArtistIdentityCache.get(cacheKey);
}

// Master Artist Image Resolver
export async function resolveArtistImage(
  artistName,
  spotifyToken,
  {
    skipWikipedia = false,
    spotifyImageFallback = "",
    artistId = null,
    artistNameAmbiguous = false,
    signal,
  } = {},
) {
  if (signal?.aborted) throw new DOMException("Request cancelled.", "AbortError");
  if (!artistName) return FALLBACK_ARTIST_IMAGE;

  const canonicalName = artistNameAmbiguous
    ? artistName
    : formatArtistDisplayName(artistName);
  const custom = artistNameAmbiguous
    ? null
    : getCustomImage(canonicalName, "music");
  if (custom) return custom;

  try {
    const deezerImage = await fetchDeezerArtistImage(
      canonicalName,
      artistId,
      artistNameAmbiguous,
      { signal },
    );
    if (deezerImage) return deezerImage;
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    console.warn(
      `Could not load the Deezer image for ${canonicalName}:`,
      error,
    );
  }

  if (artistNameAmbiguous) return FALLBACK_ARTIST_IMAGE;
  if (spotifyImageFallback) return spotifyImageFallback;

  const spotifyArtist = await resolveSpotifyArtistIdentity(
    canonicalName,
    spotifyToken,
  );
  if (signal?.aborted) throw new DOMException("Request cancelled.", "AbortError");
  if (spotifyArtist?.imageUrl) return spotifyArtist.imageUrl;

  if (!skipWikipedia) {
    try {
      const wikiDetails = await fetchWikipediaArtistSummary(canonicalName, { signal });
      if (wikiDetails.imageUrl) return wikiDetails.imageUrl;
    } catch (error) {
      if (error?.name === "AbortError") throw error;
      console.warn(
        `Could not load the Wikipedia image for ${canonicalName}:`,
        error,
      );
    }
  }

  return FALLBACK_ARTIST_IMAGE;
}

// Featured music combines Apple charts with artist identity and artwork lookups.
async function fetchAppleMusicChart(chartType, signal) {
  const chartName = chartType === "songs" ? "topsongs" : "topalbums";
  const url = `https://itunes.apple.com/us/rss/${chartName}/limit=${FEATURED_CHART_SIZE}/json`;
  const response = await fetchAppleCatalog(url, signal);
  if (!response.ok) {
    throw new Error(`iTunes chart request failed: ${response.status}`);
  }

  const data = await response.json();
  if (!Array.isArray(data.feed?.entry)) {
    throw new Error("iTunes chart response did not include results.");
  }

  return data.feed.entry.map((entry) => {
    const artistUrl = entry["im:artist"]?.attributes?.href || "";
    const artistId = artistUrl.match(/\/(\d+)(?:\?|$)/)?.[1] || null;
    const images = entry["im:image"] || [];
    const links = Array.isArray(entry.link)
      ? entry.link
      : entry.link
        ? [entry.link]
        : [];
    const categories = Array.isArray(entry.category)
      ? entry.category
      : [entry.category];

    return {
      id: entry.id?.attributes?.["im:id"] || "",
      name: entry["im:name"]?.label || "",
      artistName: entry["im:artist"]?.label || "",
      artistId,
      artistUrl,
      releaseDate: entry["im:releaseDate"]?.label || null,
      artworkUrl100: images[images.length - 1]?.label || "",
      url:
        links.find((link) => link.attributes?.rel === "alternate")?.attributes
          ?.href ||
        entry.id?.label ||
        "",
      genres: categories
        .map((category) => category?.attributes?.label)
        .filter(Boolean)
        .map((name) => ({ name })),
    };
  });
}

function getFeaturedChartImage(artworkUrl) {
  return artworkUrl?.replace(/\/\d+x\d+bb\./, "/1000x1000bb.") || "";
}

function createFeaturedMusicItem(entry, type) {
  const imageUrl = getFeaturedChartImage(entry.artworkUrl100);
  const genres = (entry.genres || [])
    .map((genre) => genre.name)
    .filter((genre) => genre && genre !== "Music");
  const commonDetails = {
    artist: entry.artistName,
    artistId: entry.artistId,
    releaseDate: entry.releaseDate || null,
    externalUrl: entry.url || "",
    genres,
  };

  if (type === "song") {
    return createHomeItem(
      entry.id,
      entry.name,
      "song",
      imageUrl,
      FALLBACK_ALBUM_IMAGE,
      { ...commonDetails, trackId: entry.id },
    );
  }

  return createHomeItem(
    entry.id,
    entry.name,
    "album",
    imageUrl,
    FALLBACK_ALBUM_IMAGE,
    {
      ...commonDetails,
      collectionId: entry.id,
    },
  );
}

function getChartArtists(songEntries, albumEntries) {
  const artists = new Map();

  for (const entries of [songEntries, albumEntries]) {
    entries.forEach((entry, index) => {
      if (!entry.artistName) return;

      const key = normalizeArtistName(entry.artistName);
      const existing = artists.get(key) || {
        id: entry.artistId || key,
        name: entry.artistName,
        artistId: entry.artistId || null,
        externalUrl: entry.artistUrl || "",
        chartAppearances: 0,
        chartPositionScore: 0,
        primaryGenreName:
          entry.genres?.find((genre) => genre.name !== "Music")?.name || "",
      };

      existing.chartAppearances += 1;
      existing.chartPositionScore += entries.length - index;
      if (!existing.artistId && entry.artistId)
        existing.artistId = entry.artistId;
      if (!existing.externalUrl && entry.artistUrl) {
        existing.externalUrl = entry.artistUrl;
      }
      artists.set(key, existing);
    });
  }

  return [...artists.values()]
    .sort(
      (left, right) =>
        right.chartAppearances - left.chartAppearances ||
        right.chartPositionScore - left.chartPositionScore ||
        left.name.localeCompare(right.name),
    )
    .slice(0, FEATURED_ITEM_COUNT);
}

export async function fetchFeaturedMusicContent(signal) {
  const [songEntries, albumEntries] = await Promise.all([
    fetchAppleMusicChart("songs", signal),
    fetchAppleMusicChart("albums", signal),
  ]);
  const songs = songEntries
    .filter((entry) => entry.id && entry.name && entry.artistName)
    .map((entry) => createFeaturedMusicItem(entry, "song"));
  const albums = albumEntries
    .filter((entry) => entry.id && entry.name && entry.artistName)
    .map((entry) => createFeaturedMusicItem(entry, "album"));
  const recentCutoff = Date.now() - RECENT_RELEASE_DAYS * 24 * 60 * 60 * 1000;
  const recentReleases = [...songs, ...albums]
    .filter((item) => {
      const releaseTime = Date.parse(item.releaseDate || "");
      return (
        Number.isFinite(releaseTime) &&
        releaseTime >= recentCutoff &&
        releaseTime <= Date.now()
      );
    })
    .sort(
      (left, right) =>
        Date.parse(right.releaseDate) - Date.parse(left.releaseDate),
    )
    .slice(0, FEATURED_ITEM_COUNT);

  const artists = await Promise.all(
    getChartArtists(songEntries, albumEntries).map(async (artist) => {
      const imageUrl = await resolveArtistImage(artist.name, null, {
        artistId: artist.artistId,
        signal,
      });
      return createHomeItem(
        artist.id,
        artist.name,
        "artist",
        imageUrl,
        FALLBACK_ARTIST_IMAGE,
        {
          artistId: artist.artistId,
          itunesArtistName: artist.name,
          primaryGenreName: artist.primaryGenreName,
          genres: artist.primaryGenreName ? [artist.primaryGenreName] : [],
          externalUrl: artist.externalUrl,
        },
      );
    }),
  );

  return {
    artists,
    songs: songs.slice(0, FEATURED_ITEM_COUNT),
    albums: albums.slice(0, FEATURED_ITEM_COUNT),
    recentReleases,
  };
}

// Build the music categories from iTunes, applying shared image fallbacks.
export async function fetchHomeMusicContent(signal) {
  const spotifyToken = await getSpotifyAccessToken();
  if (signal?.aborted) throw new DOMException("Request cancelled.", "AbortError");

  const [genresData, artistsData, albumsData] = await Promise.all([
    Promise.all(
      HOME_MUSIC_GENRES.map(async (genre) => {
        const formattedName = formatGenreName(genre);
        const customImg = getCustomImage(formattedName, "music");

        return createHomeItem(
          genre,
          formattedName,
          "genre",
          customImg,
          FALLBACK_ALBUM_IMAGE,
          {},
        );
      }),
    ),
    Promise.all(
      HOME_MUSIC_ARTISTS.map(async (artistName) => {
        const { items } = await searchItunes("musicArtist", artistName, {
          limit: 50,
          signal,
        });
        const artist =
          items.find(
            (item) =>
              normalizeArtistName(item.artistName) ===
              normalizeArtistName(artistName),
          ) || items[0];
        const resolvedImg = await resolveArtistImage(artistName, spotifyToken, {
          artistId: artist?.artistId,
          signal,
        });
        const displayName = formatArtistDisplayName(
          artist?.artistName || artistName,
        );
        const artistImage = resolvedImg;

        return createHomeItem(
          artist?.artistId || artistName,
          displayName,
          "artist",
          artistImage,
          FALLBACK_ARTIST_IMAGE,
          {
            artistId: artist?.artistId,
            itunesArtistName: artist?.artistName || artistName,
            primaryGenreName: artist?.primaryGenreName || "",
            genres: artist?.primaryGenreName ? [artist.primaryGenreName] : [],
            externalUrl: artist?.artistLinkUrl || "",
          },
        );
      }),
    ),
    Promise.all(
      HOME_MUSIC_ALBUMS.map(async ({ artist, album }) => {
        const { items } = await searchItunes("album", `${album} ${artist}`, {
          limit: 50,
          signal,
        });
        const exactMatches = items.filter(
          (item) =>
            normalizeArtistName(item.collectionName) ===
              normalizeArtistName(album) &&
            normalizeArtistName(item.artistName) ===
              normalizeArtistName(artist),
        );
        let albumData =
          exactMatches.find((item) => item.artworkUrl100) || exactMatches[0];
        if (!albumData) {
          let artistRecord = items.find(
            (item) =>
              item.artistId &&
              normalizeArtistName(item.artistName) ===
                normalizeArtistName(artist),
          );
          if (!artistRecord) {
            const artistResults = await searchItunes("musicArtist", artist, {
              limit: 10,
              signal,
            });
            artistRecord = artistResults.find(
              (item) =>
                normalizeArtistName(item.artistName) ===
                normalizeArtistName(artist),
            );
          }
          if (artistRecord?.artistId) {
            const artistAlbums = await lookupItunes(
              artistRecord.artistId,
              "album",
              { limit: 200, signal },
            );
            albumData = artistAlbums.find(
              (item) =>
                item.wrapperType === "collection" &&
                normalizeArtistName(item.collectionName) ===
                  normalizeArtistName(album) &&
                normalizeArtistName(item.artistName) ===
                  normalizeArtistName(artist),
            );
          }
        }
        const spotifyAlbum =
          !albumData?.artworkUrl100 ||
          !albumData?.trackCount ||
          !albumData?.primaryGenreName
            ? await searchSpotifyItem("album", album, artist, spotifyToken)
            : null;
        let artistGenre = "";
        if (!albumData?.primaryGenreName && !spotifyAlbum?.genres?.length) {
          try {
            const artistResults = await searchItunes("musicArtist", artist, {
              limit: 50,
              signal,
            });
            const artistRecord = artistResults.find(
              (item) =>
                normalizeArtistName(item.artistName) ===
                normalizeArtistName(artist),
            );
            artistGenre = artistRecord?.primaryGenreName || "";
          } catch (error) {
            if (error?.name === "AbortError") throw error;
            console.warn(`Could not load the genre for ${artist}:`, error);
          }
        }
        const primaryGenreName =
          albumData?.primaryGenreName ||
          spotifyAlbum?.genres?.[0] ||
          artistGenre;
        const trackCount =
          Number(albumData?.trackCount) || spotifyAlbum?.trackCount || null;
        const rawImg =
          albumData?.artworkUrl100?.replace(/\/\d+x\d+bb\./, "/1000x1000bb.") ||
          spotifyAlbum?.imageUrl ||
          "";
        const fallback = getCustomImage(album, "music") || FALLBACK_ALBUM_IMAGE;

        return createHomeItem(
          albumData?.collectionId || `${album}-${artist}`,
          albumData?.collectionName || album,
          "album",
          rawImg,
          fallback,
          {
            artist: albumData?.artistName || artist,
            collectionId: albumData?.collectionId || null,
            spotifyAlbumId: spotifyAlbum?.albumId || null,
            primaryGenreName,
            genres: albumData?.primaryGenreName
              ? [albumData.primaryGenreName]
              : spotifyAlbum?.genres?.length
                ? spotifyAlbum.genres
                : artistGenre
                  ? [artistGenre]
                  : [],
            trackCount,
            itemCount: trackCount ? `${trackCount} tracks` : null,
            releaseDate:
              albumData?.releaseDate?.slice(0, 10) ||
              spotifyAlbum?.releaseDate ||
              null,
            externalUrl:
              albumData?.collectionViewUrl ||
              (spotifyAlbum?.matched ? spotifyAlbum.url : ""),
          },
        );
      }),
    ),
  ]);

  return {
    genres: genresData,
    artists: artistsData,
    albums: albumsData,
  };
}
