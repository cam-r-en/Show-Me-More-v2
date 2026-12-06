// IGDB platform IDs grouped under the family names used by the app's forms and home page.
export const PLATFORM_IDS = {
  playstation: [167, 48, 9, 8, 7, 38, 46],
  xbox: [169, 49, 12, 11],
  nintendo: [508, 130, 5, 41, 21, 4, 19, 18, 33, 22, 24, 20, 37],
  pc: [6, 3, 14],
  mobile: [39, 34],
  ios: [39],
  android: [34],
};

// The platform filter is inclusive; a true exclusive must list only allowed IDs.
// Games with missing or malformed platform data fail closed instead of being mislabeled.
export function isGameExclusiveToPlatforms(game, allowedPlatformIds) {
  const platforms = game.platforms || [];
  if (
    !platforms.length ||
    platforms.some(
      (entry) =>
        entry.platform?.id === undefined || entry.platform?.id === null,
    )
  ) {
    return false;
  }
  const gamePlatformIds = platforms.map((entry) => Number(entry.platform.id));
  if (gamePlatformIds.some((id) => !Number.isInteger(id))) return false;

  const allowedIds = new Set(allowedPlatformIds);
  return gamePlatformIds.every((id) => allowedIds.has(id));
}
