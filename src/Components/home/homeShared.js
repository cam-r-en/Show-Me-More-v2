import { MUSIC_CUSTOM_IMAGES, MUSIC_GLOBAL_IMAGES } from "./homeMusicData.js";
import { GAME_CUSTOM_IMAGES, GAME_GLOBAL_IMAGES } from "./homeGameData.js";
import { BOOK_CUSTOM_IMAGES } from "./homeBookData.js";

// Helpers and artwork lookups shared by the music, game, and book home content.
export const publicAssetUrl = (path) =>
  `${import.meta.env.BASE_URL}${path.replace(/^\/+/, "")}`;

// Curated artwork overrides shared by home cards and result cards. Each media
// type's images live in its own data file.
export const customImages = {
  music: MUSIC_CUSTOM_IMAGES,
  game: GAME_CUSTOM_IMAGES,
  ...BOOK_CUSTOM_IMAGES,
  globals: { ...MUSIC_GLOBAL_IMAGES, ...GAME_GLOBAL_IMAGES },
};

// Shared by artist cards and autocomplete when providers have no artwork.
export const FALLBACK_ARTIST_IMAGE = publicAssetUrl(
  "imgs/Music/Default [Artists].png",
);
export const FALLBACK_ALBUM_IMAGE = publicAssetUrl("imgs/Music/Default [Albums].png");
export const FEATURED_ITEM_COUNT = 8;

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
    .join("-")
    .replace(/R&b/gi, "R&B");
}

export function createHomeItem(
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
