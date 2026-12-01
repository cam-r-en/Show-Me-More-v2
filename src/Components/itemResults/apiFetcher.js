import {
  fetchMoreAlbumResults,
  fetchLastfmResults,
  fetchMoreGenreResults,
  fetchMusicSuggestions,
  getAccessToken,
} from "./musicResults.js";
import {
  fetchGameResults,
  fetchGameSuggestions,
  fetchMoreGameResults,
} from "./gameResults.js";

// Results uses the matching provider's pagination function for each category.
export {
  fetchMoreAlbumResults,
  fetchMoreGenreResults,
  fetchMoreGameResults,
  getAccessToken,
};

// Match each form field's suggestionType to the provider that knows its data.
const suggestionProviders = {
  album: (query) => fetchMusicSuggestions("album", query),
  artist: (query) => fetchMusicSuggestions("artist", query),
  game: (query) => fetchGameSuggestions(query),
};

export async function fetchSearchSuggestions(type, query) {
  const provider = suggestionProviders[type];
  if (!provider) {
    throw new Error(`No suggestion provider configured for: ${type}`);
  }
  return provider(query);
}

export async function fetchResultsByCategory(searchData) {
  switch (searchData.category) {
    case "Music":
      return await fetchLastfmResults(searchData);
    case "Games":
      return await fetchGameResults(searchData);
    default:
      throw new Error(`Unsupported category: ${searchData.category}`);
  }
}