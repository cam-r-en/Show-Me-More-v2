// RAWG numeric platform IDs grouped under the family names used by the app's forms and home page.
export const PLATFORM_IDS = {
  playstation: [187, 18, 16, 15, 27, 19, 17],
  xbox: [186, 1, 14, 80],
  nintendo: [7, 8, 9, 10, 11, 13, 83, 24, 26, 43, 49, 79, 105],
  pc: [4],
  mobile: [3, 21],
  ios: [3],
  android: [21],
};

// RAWG's platform filter is inclusive; a true exclusive must list only allowed IDs.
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
