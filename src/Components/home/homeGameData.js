// Static game content for the home page. Edit these lists to change which
// genres, games, and consoles appear on the game shelves.
export const FEATURED_GAME_DECADE_START_YEAR = 2020;
export const FEATURED_EXCLUSIVE_GAME_PAGE_SIZE = 40;
export const FEATURED_EXCLUSIVE_GAME_MAX_PAGES = 4;
export const FEATURED_GAME_ESRB_RATINGS = new Set([
  "everyone",
  "everyone-10-plus",
  "teen",
  "mature",
]);

export const HOME_GAME_GENRES = [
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

// IGDB slugs.
export const HOME_GAMES = [
  "grand-theft-auto-vi",
  "call-of-duty",
  "the-last-of-us",
  "minecraft--1",
  "marvels-spider-man",
  "super-mario-odyssey",
  "resident-evil-4",
  "borderlands-2",
  "the-legend-of-zelda-breath-of-the-wild",
  "left-4-dead-2",
];

// IGDB platform IDs and their display names must stay in the same order.
export const HOME_CONSOLE_IDS = [6, 48, 49, 130, 39];
export const HOME_CONSOLE_NAMES = [
  "Steam",
  "Playstation",
  "Xbox",
  "Nintendo",
  "Mobile",
];

// Genre artwork lives in public/imgs; paths are relative to the public folder.
export const GAME_CUSTOM_IMAGES = {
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
};

// Console artwork used in any category.
export const GAME_GLOBAL_IMAGES = {
  Mobile:
    "https://i.etsystatic.com/42571958/r/il/dc037c/5669149603/il_1080xN.5669149603_lf6q.jpg",
  Steam:
    "https://store.fastly.steamstatic.com/public/shared/images/responsive/steam_share_image.jpg",
  Nintendo:
    "https://i.pinimg.com/736x/f4/17/f2/f417f2197cee8cf7db2120edfb61a617.jpg",
  Playstation:
    "https://static0.srcdn.com/wordpress/wp-content/uploads/2025/08/playstation-logo-shapes.jpg?w=1600&h=1200&fit=crop",
  Xbox: "https://static0.polygonimages.com/wordpress/wp-content/uploads/chorus/uploads/chorus_asset/file/23179404/jbareham_220118_ecl1087_stock_xbox_0002.jpg",
};
