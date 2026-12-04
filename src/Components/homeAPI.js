import { PLATFORM_IDS } from "./itemResults/platformIds.js";
import { FALLBACK_GAME_IMAGE } from "./itemResults/gameResults.js";
import {
  fetchDeezerArtistImage,
  fetchWikipediaArtistSummary,
  lookupItunes,
  searchItunes,
  searchSpotifyItem,
} from "./fullCard/mediaAPI.js";

const RAWG_API_KEY = import.meta.env.VITE_RAWG_API_KEY;
const SPOTIFY_CLIENT_ID = import.meta.env.VITE_SPOTIFY_CLIENT_ID;
const SPOTIFY_CLIENT_SECRET = import.meta.env.VITE_SPOTIFY_CLIENT_SECRET;
const publicAssetUrl = (path) =>
  `${import.meta.env.BASE_URL}${path.replace(/^\/+/, "")}`;

export const customImages = {
  music: {
    Pop: "imgs/Music/Genres - Pop.png",
    Rock: "imgs/Music/Genres - Rock.png",
    "Hip-Hop": "imgs/Music/Genres - Hip-Hop.png",
    "R&b": "imgs/Music/Genres - R&B.png",
    Alternative: "imgs/Music/Genres - Alternative.png",
    Country: "imgs/Music/Genres - Country.png",
    Metal: "imgs/Music/Genres - Metal.png",
    Indie: "imgs/Music/Genres - Indie.png",
    Jazz: "imgs/Music/Genres - Jazz.png",
    Blues: "imgs/Music/Genres - Blues.png",
  },
  game: {
    Action: "imgs/Games/Genres - Action [G].png",
    Adventure: "imgs/Games/Genres - Adventure [G].png",
    Indie: "imgs/Games/Genres - Indie [G].png",
    Platformer: "imgs/Games/Genres - Platformer [G].png",
    Shooter: "imgs/Games/Genres - Shooter [G].png",
    Simulation: "imgs/Games/Genres - Simulation [G].png",
    Fighting: "imgs/Games/Genres - Fighting [G].png",
    Racing: "imgs/Games/Genres - Racing [G].png",
    Casual: "imgs/Games/Genres - Casual [G].png",
    Sports: "imgs/Games/Genres - Sports [G].png",
  },
  globals: {
    Mobile: "https://i.etsystatic.com/42571958/r/il/dc037c/5669149603/il_1080xN.5669149603_lf6q.jpg",
    "Kanye West":
      "https://i.guim.co.uk/img/static/sys-images/Guardian/Pix/pictures/2015/6/19/1434708090471/1c912231-6c94-4b10-afa3-8828f5a3ed7f-620x372.jpeg?width=465&dpr=1&s=none&crop=none",
    Steam:
      "https://store.fastly.steamstatic.com/public/shared/images/responsive/steam_share_image.jpg",
    Nintendo:
      "https://i.pinimg.com/736x/f4/17/f2/f417f2197cee8cf7db2120edfb61a617.jpg",
    Playstation:
      "https://static0.srcdn.com/wordpress/wp-content/uploads/2025/08/playstation-logo-shapes.jpg?w=1600&h=1200&fit=crop",
    Xbox: "https://static0.polygonimages.com/wordpress/wp-content/uploads/chorus/uploads/chorus_asset/file/23179404/jbareham_220118_ecl1087_stock_xbox_0002.jpg",
    "Grand Theft Auto V":
      "https://www.chromethemer.com/download/hd-wallpapers/gta-5-trunk-1920x1080.jpg",
    "Fortnite: Save The World":
      "https://images2.minutemediacdn.com/image/upload/c_crop,w_1280,h_720,x_0,y_0/c_fill,w_720,ar_16:9,f_auto,q_auto,g_auto/images/voltaxMediaLibrary/mmsport/esports_illustrated/01jbd16xm5dvta24j9dc.jpg",
    "Super Mario Odyssey":
      "https://media.cnn.com/api/v1/images/stellar/prod/171026154128-super-mario-pic-1.jpg?q=w_1600,h_1600,x_0,y_0,c_fill",
  },
};
// Shared by artist cards and autocomplete when providers have no artwork.
export const FALLBACK_ARTIST_IMAGE = publicAssetUrl(
  "imgs/Default [Artists].png",
);
const FALLBACK_ALBUM_IMAGE = publicAssetUrl("imgs/Default [Albums].png");
// Helper: Safely retrieve namespaced custom images
export function getCustomImage(name, mediaType = "music") {
  if (!name) return null;
  const image = customImages[mediaType]?.[name] || customImages.globals?.[name];
  if (!image) return null;
  return image.startsWith("http") ? image : publicAssetUrl(image);
}

// Format genre title: "hip-hop" -> "Hip-Hop", "pop" -> "Pop"
export function formatGenreName(str) {
  if (!str) return "";
  return str
    .split(/[-_\s]+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join("-");
}
export function formatArtistDisplayName(name) {
  const artistAliases = {
    traviscott: "Travis Scott",
    jacqueswebsterii: "Travis Scott",
    jacquesbermonwebsterii: "Travis Scott",
    aubreygraham: "Drake",
    aubreydrakegraham: "Drake",
  };
  const normalizedName = name?.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (normalizedName && artistAliases[normalizedName]) {
    return artistAliases[normalizedName];
  }
  return name;
}
function normalizeArtistName(name) {
  return name?.toLowerCase().replace(/[^a-z0-9]/g, "") || "";
}

const spotifyArtistIdentityCache = new Map();
const wikidataArtistIdentityCache = new Map();

export async function resolveWikidataArtistIdentity(artistName) {
  if (!artistName) return null;

  const cacheKey = normalizeArtistName(artistName);
  if (!wikidataArtistIdentityCache.has(cacheKey)) {
    const request = (async () => {
      try {
        const params = new URLSearchParams({
          action: "wbsearchentities",
          search: artistName,
          language: "en",
          format: "json",
          limit: "5",
          origin: "*",
        });
        const response = await fetch(
          `https://www.wikidata.org/w/api.php?${params.toString()}`,
        );
        if (!response.ok) {
          wikidataArtistIdentityCache.delete(cacheKey);
          console.warn(
            `Wikidata artist identity search failed for "${artistName}": ${response.status}`,
          );
          return null;
        }

        const results = (await response.json()).search || [];
        const aliasMatch = results.find(
          (result) =>
            result.match?.type === "alias" &&
            normalizeArtistName(result.match.text) === cacheKey &&
            normalizeArtistName(result.label) !== cacheKey &&
            /\b(rapper|singer|musician|record producer|songwriter|composer|vocalist|band|disc jockey|dj)\b/i.test(
              result.description || "",
            ),
        );
        return aliasMatch
          ? { id: aliasMatch.id, name: aliasMatch.label }
          : null;
      } catch (error) {
        wikidataArtistIdentityCache.delete(cacheKey);
        console.warn(
          `Wikidata artist identity search failed for "${artistName}":`,
          error,
        );
        return null;
      }
    })();
    wikidataArtistIdentityCache.set(cacheKey, request);
  }

  return wikidataArtistIdentityCache.get(cacheKey);
}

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
      try {
        const params = new URLSearchParams({
          q: artistName,
          type: "artist",
          limit: "10",
        });
        const response = await fetch(
          `https://api.spotify.com/v1/search?${params.toString()}`,
          { headers: { Authorization: `Bearer ${token}` } },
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
  { skipWikipedia = false, spotifyImageFallback = "" } = {},
) {
  if (!artistName) return FALLBACK_ARTIST_IMAGE;

  const custom = getCustomImage(artistName, "music");
  if (custom) return custom;

  try {
    const deezerImage = await fetchDeezerArtistImage(artistName);
    if (deezerImage) return deezerImage;
  } catch (error) {
    console.warn(`Could not load the Deezer image for ${artistName}:`, error);
  }

  if (spotifyImageFallback) return spotifyImageFallback;

  const spotifyArtist = await resolveSpotifyArtistIdentity(
    artistName,
    spotifyToken,
  );
  if (spotifyArtist?.imageUrl) return spotifyArtist.imageUrl;

  if (!skipWikipedia) {
    try {
      const wikiDetails = await fetchWikipediaArtistSummary(artistName);
      if (wikiDetails.imageUrl) return wikiDetails.imageUrl;
    } catch (error) {
      console.warn(`Could not load the Wikipedia image for ${artistName}:`, error);
    }
  }

  return FALLBACK_ARTIST_IMAGE;
}

function createHomeItem(
  id,
  name,
  type,
  rawImageUrl,
  fallbackUrl,
  extraProps = {},
) {
  const finalImage =
    rawImageUrl &&
    rawImageUrl.trim() !== "" &&
    !rawImageUrl.includes("2a96cbd8b46e442fc41c2b86b821562f")
      ? rawImageUrl
      : fallbackUrl;

  return {
    id,
    name,
    title: name,
    type,
    imageUrl: finalImage,
    image: finalImage,
    images: [{ url: finalImage }],
    icons: [{ url: finalImage }],
    ...extraProps,
  };
}

// Build the home-page categories from iTunes and RAWG, applying shared image fallbacks.
export async function fetchHomeContent() {
  const spotifyToken = await getSpotifyAccessToken();

  const chosenGenres = [
    "pop",
    "hip-hop",
    "rock",
    "r&b",
    "alternative",
    "country",
    "metal",
    "indie",
    "jazz",
    "blues",
  ];
  const chosenArtists = [
    "Kendrick Lamar",
    "Drake",
    "Eminem",
    "Kanye West",
    "The Weeknd",
    "Radiohead",
    "Frank Ocean",
    "Tyler, The Creator",
    "Billie Eilish",
    "Michael Jackson",
  ];
  const chosenAlbums = [
    { artist: "Kendrick Lamar", album: "To Pimp a Butterfly" },
    { artist: "Kanye West", album: "My Beautiful Dark Twisted Fantasy" },
    { artist: "Radiohead", album: "OK Computer" },
    { artist: "Frank Ocean", album: "Blonde" },
    { artist: "Tyler, The Creator", album: "IGOR" },
    { artist: "The Weeknd", album: "After Hours" },
    { artist: "Marvin Gaye", album: "What's Going On" },
    { artist: "Travis Scott", album: "ASTROWORLD" },
    { artist: "Eminem", album: "The Marshall Mathers LP" },
    { artist: "Michael Jackson", album: "Thriller" },
  ];

  const chosenGameGenres = [
    "action",
    "adventure",
    "platformer",
    "shooter",
    "simulation",
    "fighting",
    "racing",
    "casual",
    "indie",
    "sports",
  ];
  const chosenGames = [
    "grand-theft-auto-v",
    "call-of-duty",
    "the-last-of-us",
    "minecraft",
    "marvels-spider-man",
    "super-mario-odyssey",
    "resident-evil-4",
    "borderlands-2",
    "the-legend-of-zelda-breath-of-the-wild",
    "fortnite",
  ];
  // Fetch one representative RAWG platform per family; PLATFORM_IDS supplies the full family.
  const chosenConsoleIds = [4, 18, 1, 7, 3];
  const chosenConsoleNames = [
    "Steam",
    "Playstation",
    "Xbox",
    "Nintendo",
    "Mobile",
  ];

  const [genresData, artistsData, albumsData] = await Promise.all([
    Promise.all(chosenGenres.map(async (genre) => {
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
    })),
    Promise.all(
      chosenArtists.map(async (artistName) => {
        const { items } = await searchItunes("musicArtist", artistName, {
          limit: 50,
        });
        const artist =
          items.find(
            (item) =>
              normalizeArtistName(item.artistName) ===
              normalizeArtistName(artistName),
          ) || items[0];
        const resolvedImg = await resolveArtistImage(artistName, spotifyToken);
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
            primaryGenreName: artist?.primaryGenreName || "",
            genres: artist?.primaryGenreName ? [artist.primaryGenreName] : [],
            externalUrl: artist?.artistLinkUrl || "",
          },
        );
      }),
    ),
    Promise.all(
      chosenAlbums.map(async ({ artist, album }) => {
        const { items } = await searchItunes("album", `${album} ${artist}`, {
          limit: 50,
        });
        const exactMatches = items.filter(
          (item) =>
            normalizeArtistName(item.collectionName) ===
              normalizeArtistName(album) &&
            normalizeArtistName(item.artistName) ===
              normalizeArtistName(artist),
        );
        let albumData =
          exactMatches.find((item) => item.artworkUrl100) ||
          exactMatches[0];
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
              { limit: 200 },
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
        if (
          !albumData?.primaryGenreName &&
          !spotifyAlbum?.genres?.length
        ) {
          try {
            const artistResults = await searchItunes("musicArtist", artist, {
              limit: 50,
            });
            const artistRecord = artistResults.find(
              (item) =>
                normalizeArtistName(item.artistName) ===
                normalizeArtistName(artist),
            );
            artistGenre = artistRecord?.primaryGenreName || "";
          } catch (error) {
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
          albumData?.artworkUrl100?.replace(/\/\d+x\d+bb\./, "/600x600bb.") ||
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
            itemCount: trackCount
              ? `${trackCount} tracks`
              : null,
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

  let rawGameGenres = [];
  let rawGamesData = [];
  let consolesData = [];
  try {
    [rawGameGenres, rawGamesData, consolesData] = await Promise.all([
      Promise.all(
        chosenGameGenres.map((slug) =>
          fetch(
            `https://api.rawg.io/api/genres/${slug}?key=${RAWG_API_KEY}`,
          ).then((res) => res.json()),
        ),
      ),
      Promise.all(
        chosenGames.map((slug) =>
          fetch(
            `https://api.rawg.io/api/games/${slug}?key=${RAWG_API_KEY}`,
          ).then((res) => res.json()),
        ),
      ),
      Promise.all(
        chosenConsoleIds.map((id) =>
          fetch(
            `https://api.rawg.io/api/platforms/${id}?key=${RAWG_API_KEY}`,
          ).then((res) => res.json()),
        ),
      ),
    ]);
  } catch (error) {
    console.error("Error fetching home game content:", error);
  }

  // Format Game Genres
  const gameGenreData = rawGameGenres.map((genre) => {
    const formattedName = genre.name || formatGenreName(genre.slug);
    const customImg = getCustomImage(formattedName, "game");

    return {
      ...genre,
      type: "game-genre",
      name: formattedName,
      image_background:
        customImg || genre.image_background || FALLBACK_ALBUM_IMAGE,
      imageUrl: customImg || genre.image_background || FALLBACK_ALBUM_IMAGE,
    };
  });

  // Format Games (Checks globals first for GTA V, Mario, Fortnite, etc.)
  const gamesData = rawGamesData.map((game) => {
    const customImg =
      getCustomImage(game.name, "globals") || getCustomImage(game.name, "game");
    // Extract Developers
    const developersList =
      game.developers?.map((d) => d.name).join(", ") || null;
    // Extract Platforms
    const platformsList =
      game.platforms?.map((p) => p.platform.name).join(", ") || null;
    const esrbRatingName = game.esrb_rating?.name || null;

    const rawDesc = game.description_raw || game.description || "";

    // RAWG descriptions can append translated copies; keep the English portion for the modal.
    const englishDesc = rawDesc.split(
      /(?:Español|Spanish|Versión en español|Traducción)[:\s*-]+/i,
    )[0];

    const cleanBio = englishDesc
      ? englishDesc.replace(/<a\b[^>]*>(.*?)<\/a>/gi, "").trim()
      : null;

    return {
      ...game,
      type: "game",
      slug: game.slug || game.name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      background_image:
        customImg || game.background_image || FALLBACK_GAME_IMAGE,
      imageUrl: customImg || game.background_image || FALLBACK_GAME_IMAGE,
      description: cleanBio,
      about: cleanBio,
      developers: developersList,
      esrbRating: esrbRatingName,
      platforms: platformsList,
    };
  });

  // Format Consoles
  // Mark these as console cards so the modal loads platform descriptions and exclusives.
  const consolesWithNames = consolesData.map((console, idx) => {
    const consoleName = chosenConsoleNames[idx];
    const family = consoleName === "Steam" ? "pc" : consoleName.toLowerCase();
    const customImg = getCustomImage(consoleName, "globals");

    return {
      ...console,
      type: "console",
      name: consoleName,
      platformIds: PLATFORM_IDS[family] || [console.id],
      // Mobile is a family spanning phone platforms, not the representative iOS record.
      description:
        consoleName === "Mobile"
          ? "Games available on iOS, Android, or both."
          : console.description,
      image_background:
        customImg || console.image_background || FALLBACK_ALBUM_IMAGE,
      imageUrl: customImg || console.image_background || FALLBACK_ALBUM_IMAGE,
    };
  });

  return {
    music: {
      genres: genresData || [],
      artists: artistsData || [],
      albums: albumsData || [],
    },
    games: {
      genres: gameGenreData || [],
      popular: gamesData || [],
      consoles: consolesWithNames || [],
    },
  };
}
