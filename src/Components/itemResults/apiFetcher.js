import {
  fetchMoreAlbumResults,
  fetchMusicResults,
  fetchMoreGenreResults,
  fetchMusicSuggestions,
  getAccessToken,
} from "./music/musicResults.js";
import {
  fetchGameResults,
  fetchGameSuggestions,
  fetchMoreGameResults,
} from "./games/gameResults.js";
import { fetchBookResults, fetchMoreBookResults, fetchBookSuggestions } from "./books/bookResults.js";

// Results uses the matching provider's pagination function for each category.
export {
  fetchMoreAlbumResults,
  fetchMoreGenreResults,
  fetchMoreGameResults,
  fetchMoreBookResults,
  getAccessToken,
};

// Match each form field's suggestionType to the provider that knows its data.
const suggestionProviders = {
  album: (query, options) => fetchMusicSuggestions("album", query, options),
  artist: (query, options) => fetchMusicSuggestions("artist", query, options),
  game: (query) => fetchGameSuggestions(query),
};

export async function fetchSearchSuggestions(type, query, options = {}) {
  const bookMatch = /^book-(title|author)-(standard|comics|manga)$/.exec(type);
  if (bookMatch) return fetchBookSuggestions(bookMatch[2], bookMatch[1], query, options);
  const provider = suggestionProviders[type];
  if (!provider) {
    throw new Error(`No suggestion provider configured for: ${type}`);
  }
  return provider(query, options);
}

export async function fetchResultsByCategory(searchData, options = {}) {
  switch (searchData.category) {
    case "Music":
      return await fetchMusicResults(searchData, options);
    case "Games":
      return await fetchGameResults(searchData, options);
    case "Books":
      return await fetchBookResults(searchData, options);
    default:
      throw new Error(`Unsupported category: ${searchData.category}`);
  }
}