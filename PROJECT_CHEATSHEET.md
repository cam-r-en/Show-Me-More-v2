# Show Me More — Project Cheat Sheet

This guide describes the checked-in project files and how to find the right place
to make changes. The app is a React single-page site built with Vite. Its current
catalogs are music, games, and books/manga.

> **Scope:** `node_modules/` contains installed dependencies and `dist/` is generated
> by a build; neither is application source. Edit files under `src/`, `public/`,
> and `worker/`, not generated copies.

## The app in one pass

1. [`index.html`](./index.html) provides the page shell and `#root`.
2. [`src/main.jsx`](./src/main.jsx) mounts React, imports global CSS, and wraps the
   app in `HashRouter` (URLs look like `/#/form`).
3. [`src/App.jsx`](./src/App.jsx) declares the routes, loads the page components,
   scrolls to the top on navigation, and wraps each page in an error boundary.
4. The home page links into [`src/Pages/Form.jsx`](./src/Pages/Form.jsx). Form
   choices and submitted values are kept in React state and sent to `/results`
   as React Router `location.state`.
5. [`src/Pages/Results.jsx`](./src/Pages/Results.jsx) passes that state to
   [`src/Components/itemResults/apiFetcher.js`](./src/Components/itemResults/apiFetcher.js),
   which dispatches to the music, game, or book provider implementation.
6. Provider files normalize returned records into shared card/group shapes.
   Results handles groups, paging, load-more errors, and opening a selected item.
7. [`src/Components/fullCard/fullCard.jsx`](./src/Components/fullCard/fullCard.jsx)
   opens a stacked detail modal. [`src/Components/fullCard/useItemDetails.js`](./src/Components/fullCard/useItemDetails.js)
   loads extra provider details, while `ModalContentParts.jsx` renders the
   shared metadata, related-item lists, tracklists, and provider actions.

The home page has a separate path: `Home.jsx` renders the layout and calls
[`src/Components/homeAPI.js`](./src/Components/homeAPI.js) for curated previews
and featured lists. Books use shared catalog functions from `bookResults.js`
and `mangaResults.js`.

## Where to go for common changes

| I want to… | Start here | Also check |
|---|---|---|
| Add a music/game/book choice to the search form | [`src/Components/form.js`](./src/Components/form.js); books also use [`src/Components/books/bookOptions.js`](./src/Components/books/bookOptions.js) | [`src/Pages/Form.jsx`](./src/Pages/Form.jsx) reads the configuration; provider filters must understand the new value. |
| Add a home-page music artist, album, or genre | [`src/Components/homeAPI.js`](./src/Components/homeAPI.js), `fetchHomeMusicContent` | Put/update custom artwork in `public/imgs/` and map it in `customImages` in the same file. |
| Add a home-page game, genre, or console | [`src/Components/homeAPI.js`](./src/Components/homeAPI.js), `fetchHomeGameContent` | [`src/Components/itemResults/games/platformIds.js`](./src/Components/itemResults/games/platformIds.js), game artwork, and possibly the curated featured-game settings. |
| Change featured music or games | [`src/Components/homeAPI.js`](./src/Components/homeAPI.js), `fetchFeaturedMusicContent` / `fetchFeaturedGameContent` | [`src/Pages/Home.jsx`](./src/Pages/Home.jsx) defines row titles/descriptions and navigation; [`src/Pages/Home.css`](./src/Pages/Home.css) styles them. |
| Change featured books or home book shelves | [`src/Components/itemResults/books/bookResults.js`](./src/Components/itemResults/books/bookResults.js), `fetchFeaturedBooks` / `fetchBookHomeImages` | [`src/Components/books/bookOptions.js`](./src/Components/books/bookOptions.js) owns type/genre/author/series choices; `Home.jsx` owns section labels and display behavior. |
| Fix a music search, suggestion, or recommendation | [`src/Components/itemResults/music/musicResults.js`](./src/Components/itemResults/music/musicResults.js) | [`src/Components/fullCard/music/mediaAPI.js`](./src/Components/fullCard/music/mediaAPI.js) owns external-service requests; `apiFetcher.js` routes to it. |
| Fix game results, filters, paging, or suggestions | [`src/Components/itemResults/games/gameResults.js`](./src/Components/itemResults/games/gameResults.js) | [`worker/index.js`](./worker/index.js) translates requests to IGDB; check [`src/Components/itemResults/games/platformIds.js`](./src/Components/itemResults/games/platformIds.js) for platform families. |
| Fix book, comic, or manga search results | [`src/Components/itemResults/books/bookResults.js`](./src/Components/itemResults/books/bookResults.js) | Manga-specific catalog operations are in [`src/Components/itemResults/books/mangaResults.js`](./src/Components/itemResults/books/mangaResults.js). |
| Change what appears in a detail card | [`src/Components/fullCard/useItemDetails.js`](./src/Components/fullCard/useItemDetails.js) | [`src/Components/fullCard/utility.js`](./src/Components/fullCard/utility.js) shapes common metadata; [`src/Components/fullCard/ModalContentParts.jsx`](./src/Components/fullCard/ModalContentParts.jsx) renders it. |
| Add a link from one full card to another | [Linked full-card recipe](#recipe-add-content-and-links-to-full-cards) | Covers child item data, fetching, rendering, navigation, and styling. |
| Add movies, TV, or another media family | [New media family recipe](#recipe-add-a-new-media-family-across-the-site) | Covers form state, providers, results, full cards, home, and testing. |
| Change result-card layout or pagination controls | [`src/Pages/Results.jsx`](./src/Pages/Results.jsx) | [`src/Pages/Results.css`](./src/Pages/Results.css) styles groups, cards, and loading states. Provider pagination functions live beside each provider. |
| Change home-page layout, cards, responsive rules, or hero | [`src/Pages/Home.jsx`](./src/Pages/Home.jsx) | [`src/Pages/Home.css`](./src/Pages/Home.css). |
| Change form styles or suggestions | [`src/Pages/Form.css`](./src/Pages/Form.css) | Suggestion UI and behavior are in [`src/Pages/Form.jsx`](./src/Pages/Form.jsx). |
| Change site-wide typography, scrollbar, or base behavior | [`src/index.css`](./src/index.css) | Font packages are imported in [`src/App.jsx`](./src/App.jsx). |
| Change API error wording or recovery links | [`src/Components/ApiError.jsx`](./src/Components/ApiError.jsx) | [`src/Components/ApiError.css`](./src/Components/ApiError.css); page-level render crashes use `PageErrorBoundary.jsx`. |
| Add/move a local image or video | [`public/imgs/`](./public/imgs/) | Update the matching mapping or fallback path in `homeAPI.js` / `fullCard/utility.js`. Public files are addressed from the site base URL. |
| Change deployment or secrets/configuration | [`README.md`](./README.md), [`worker/wrangler.jsonc`](./worker/wrangler.jsonc), [`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml) | Never expose Twitch/IGDB or Spotify client secrets in a `VITE_` variable. |

## Recipe: add content and links to full cards

There are three separate ideas:

- **Metadata:** text like a release date or description inside a card.
- **Linked full card:** clicking an item opens another card in the existing
  stack, without leaving the page.
- **External link or similar results:** a provider link opens another website;
  “See Similar Results” navigates to this app's results page.

### First, follow the existing path

1. A page passes the selected item to `FullCard`. In
   [`fullCard.jsx`](./src/Components/fullCard/fullCard.jsx), `FullCardStack`
   keeps an array of open cards. `FullCardPanel` calls `useItemDetails(item, ...)`
   and passes `displayItem` plus `onOpenItem` into the card's content components.
2. [`useItemDetails.js`](./src/Components/fullCard/useItemDetails.js) fetches
   extra information based on `item.type`, stores it with
   `updateExtraDetails(...)`, and explicitly includes fields in its returned
   `displayItem`. Data in `extraDetails` is **not** automatically spread into
   `displayItem`: add your new field to that return object.
3. [`utility.js`](./src/Components/fullCard/utility.js) builds the simple
   label/value rows through `getItemDetails`. For richer sections and linked
   cards, use `FeaturedContent`, `AlbumTracklist`, or `ModalDetailsList` in
   [`ModalContentParts.jsx`](./src/Components/fullCard/ModalContentParts.jsx).
4. Calling `onOpenItem(childItem)` opens the child in the same stack. The stack
   compares type plus ID or a normalized name/creator identity, and brings an
   existing matching card forward instead of adding a duplicate. The active
   card's back/close controls return to the previous card.

### Example: add an artist card link inside album cards

This example uses fields already present on many album items. In
`FeaturedContent` in [`ModalContentParts.jsx`](./src/Components/fullCard/ModalContentParts.jsx),
add this **before** `if (!sections.length) return null;`:

```jsx
if (displayItem.type === "album" && displayItem.artist) {
  sections.push({
    title: "Artist",
    itemType: "artist",
    items: [{
      type: "artist",
      id: displayItem.artistId || displayItem.artist,
      artistId: displayItem.artistId,
      name: displayItem.artist,
    }],
  });
}
```

`FeaturedContent` already turns each entry into a button and calls
`onOpenItem(childItem)`. When the artist card opens, the existing artist branch
of `useItemDetails` loads its catalog details. An Apple `artistId` is preferable
to a name: without an ID, same-name artists can be ambiguous, and the card may
show an identity warning rather than guessing. The example deliberately does
not reuse the album cover as an artist portrait. If you have a verified portrait
URL, pass it as `imageUrl`. The current `FeaturedContent` grid may show only
text for an artist with no `imageUrl`; adjust its image/fallback condition if
you want a placeholder there.

For a one-off button rather than a cover grid, use the same object with
`onClick={() => onOpenItem(childItem)}` in `ModalDetailsList` or another child
component that receives `onOpenItem`. Use a `<button type="button">` for an
internal card, not an external `<a>`.

### Example: add a new API-supplied related-items section

Suppose a provider supplies a `relatedGames` list for a game. This is a
**template for a new feature**, not an existing `fetchRelatedGames` API:

1. Create a provider helper alongside the relevant search code (for games,
   [`gameResults.js`](./src/Components/itemResults/games/gameResults.js)).
   Fetch from an actual supported provider endpoint, validate its response, and
   normalize each entry into a card item. For example:

   ```js
   {
     type: "game",
     id: "12345",             // actual stable provider ID
     name: "Example title",
     imageUrl: "https://example.com/cover.jpg",
     externalUrl: "https://example.com/title",
   }
   ```

   These URLs and ID are shape examples, not real provider endpoints. Preserve
   provider-specific IDs and information needed to load the child card. For
   book children also keep `bookType` and, for AniList, fields such as
   `provider` and `mangaId` or `staffId`; for music preserve `artistId`,
   `collectionId`, or `trackId` as appropriate.
2. In the `resolvedType === "game"` branch of `useItemDetails`, start your
   helper and add its promise to `pendingRequests`; on success call
   `updateExtraDetails({ relatedGames })`. Pass an `AbortSignal` through the
   helper and abort it in the effect cleanup. On failure expose a useful
   per-section error and retry rather than treating a failed request as an
   empty list. `FullCardPanel` already has `detailsRetry` and
   `useItemDetails` accepts its retry version; book details provide an example
   of displaying partial errors and a retry button.
3. In the `displayItem` returned near the bottom of `useItemDetails`, add a
   default that also permits records that already contain the list:

   ```js
   relatedGames: currentExtraDetails?.relatedGames || item.relatedGames || [],
   ```

4. In `FeaturedContent`, before the early return, add:

   ```jsx
   if (displayItem.type === "game" && displayItem.relatedGames.length > 0) {
     sections.push({
       title: "Related games",
       itemType: "game",
       items: displayItem.relatedGames,
     });
   }
   ```

   The existing `seriesGames` section and `fetchGameSeriesResults` demonstrate
   the complete data → `updateExtraDetails` → `displayItem` → `sections` path.
   Avoid calling another fetch directly during render.
5. Style the new section with existing `.modal-featured-content`,
   `.modal-cover-grid`, and `.modal-cover-button` rules in
   [`Modal.css`](./src/Components/fullCard/Modal.css), or add a specific class
   there. Check desktop, tablet, phone, missing images, loading, errors, retry,
   and opening/backing out of multiple cards.

For a **plain metadata field**, fetch/preserve it the same way, then add a
conditional `addDetail("Your label", item.yourField)` inside `getItemDetails` in
`utility.js`. It will appear in the existing metadata list. For **an external
website**, update `ModalActions` or the appropriate
[`MusicProviderLink.jsx`](./src/Components/fullCard/music/MusicProviderLink.jsx) /
[`BookProviderLink.jsx`](./src/Components/fullCard/books/BookProviderLink.jsx)
chooser instead; those are not full-card navigation.

**Cross-media caveat:** Opening a linked child card and using its “See Similar
Results” button are different operations. `onOpenItem` opens the child, but
the parent page supplies `onNavigate`. In
[`Results.jsx`](./src/Pages/Results.jsx), the current book/game checks also
consider the *original search category*, so a movie linked from a book could be
sent through the book branch. For cross-media links, route primarily by the
active child item's `type` (with category fallback only when type is absent)
and update the relevant home-page `FullCard` handlers as well. Test both
opening the child and its similar-results action.

## Recipe: add a new media family across the site

Movies and TV do **not** exist in the app yet. The following is an implementation
map, not an API that is already available. The example adds a `Movies` category
with a genre search; apply the same pattern to TV shows, or design a shared
screen-media provider with distinct `movie` and `tv` item types. Decide which
provider supports your searches, details, images, attribution, and rate limits
before choosing its response fields.

### 1. Define the data contract

Choose consistent values before connecting the files:

| Purpose | Movie example |
|---|---|
| Form/result category | `"Movies"` (case-sensitive dispatcher value) |
| Subcategory and form field | `"genre"` and `movieGenres` |
| Card item type | `"movie"` |
| Search router state | `{ category: "Movies", subcategory: "genre", genres: ["Drama"] }` |
| Result item | `{ id, type: "movie", name, title, imageUrl, externalUrl }`, plus the provider's stable ID and fields needed for details |
| Result group | `{ subgenreName, items, page, hasMore, request }` |

Use the provider's stable identifier and distinguish movie IDs from TV IDs, so
stack deduplication and follow-up lookups don't mix titles. For a minimal
non-paged first version return groups with `hasMore: false`; don't advertise
more pages until the load-more handler understands the new provider.

### 2. Add the form choices and submitted state

In [`form.js`](./src/Components/form.js), add an entry to `FORM_OPTIONS`:

```js
{
  value: "Movies",
  label: "Movies",
  subOptions: [{
    value: "genre",
    label: "Genre",
    fields: [{
      id: "movieGenres",
      label: "What kinds of movies are you looking for?",
      type: "checkbox",
      options: ["Drama", "Comedy", "Action"],
    }],
  }],
}
```

`Form.jsx` already renders this non-Books checkbox structure. However, the
existing final `navigate` maps game genres from `favoriteGenres`, not
`movieGenres`. In `handleNavigation` in
[`Form.jsx`](./src/Pages/Form.jsx), add a Movies branch **after** the category
and subcategory checks and before the existing Books branch:

```js
if (category === "Movies") {
  const genres = selectedCheckboxes.movieGenres || [];
  if (!genres.length) {
    setError("Please choose a movie genre");
    return;
  }
  navigate("/results", { state: { category, subcategory, genres } });
  return;
}
```

As you add title searches, add matching radio/text subfields, validation, and
submitted state. `suggestionType` opts a text field into autocomplete; register
the new type in [`apiFetcher.js`](./src/Components/itemResults/apiFetcher.js)
and implement its provider lookup. Suggestions should preserve IDs so a chosen
title is not later confused with another title of the same name.

### 3. Implement and connect the provider

1. Create a media-specific module, for example
   `src/Components/itemResults/movies/movieResults.js`. Implement
   `fetchMovieResults(searchData, { signal } = {})`; translate the form genres
   into the provider's actual filter values, fetch and validate results,
   normalize cards, and return an array of result groups. Preserve each group's
   request and page/cursor when implementing pagination.
2. Import the function in `apiFetcher.js` and add a `case "Movies":` to
   `fetchResultsByCategory`, passing both `searchData` and `options`. Add a
   suggestion provider only when you've implemented one.
3. Reuse [`requestQueue.js`](./src/Components/requestQueue.js) and
   [`catalogCache.js`](./src/Components/catalogCache.js) where appropriate;
   define validation for the new provider's response rather than assuming
   `cachedPublicResponse` already knows its shape. Honor abort signals and
   surface HTTP, rate-limit, and invalid-response errors.
4. If the provider requires a secret or disallows browser requests, use a
   server-side adapter. [`worker/index.js`](./worker/index.js) is an IGDB
   example, not a generic proxy. Add a suitably scoped backend/Worker and
   deployment configuration rather than putting secrets into `VITE_` values.
   Check provider terms, attribution, and usage limits.

### 4. Make results and detail cards understand the new type

- [`Results.jsx`](./src/Pages/Results.jsx) recognizes groups by
  `subgenreName`; its cards read `title`, `id`, `type`, and `imageUrl`. Its
  current `handleLoadMore` explicitly routes only Books and Games to their
  pagers; everything else goes to the **music** pager. Add/import a movie
  pagination function and an explicit Movies branch before enabling
  `hasMore: true`. Update group `page`, `request`, `items`, and `hasMore`, and
  deduplicate IDs as the existing branch does.
- In the results `FullCard`'s `onNavigate`, add a movie branch that produces a
  **supported** movie search-state shape. For example, only send
  `{ category: "Movies", subcategory: "titles", subfield: "Similar Title",
  query: [itemToNavigate] }` after implementing that mode in the movie
  provider. Handle `itemToNavigate.type` before original-category fallbacks so
  cross-media child cards go to the right provider.
- Add a `movie` branch in
  [`useItemDetails.js`](./src/Components/fullCard/useItemDetails.js) for
  provider details; carry the new fields into `displayItem`. Add appropriate
  rows in [`utility.js`](./src/Components/fullCard/utility.js), linked cast or
  related titles in
  [`ModalContentParts.jsx`](./src/Components/fullCard/ModalContentParts.jsx),
  and CSS in [`Modal.css`](./src/Components/fullCard/Modal.css). For cast
  cards, define a distinct type (for example `movie-person`) and decide how
  its details and related results load.
- Add a movie fallback image under `public/imgs/` and a `movie` case in
  `getFallbackItemImage` in `utility.js`. In `Results.jsx`, also update
  `getResultImage`: it currently supplies an initial fallback only for games
  and books. Update `FeaturedContent`'s image/fallback handling and the home
  image handling for the new type too. Use `import.meta.env.BASE_URL` for
  public assets.
- Add relevant error guidance and alternative-category wording in
  [`ApiError.jsx`](./src/Components/ApiError.jsx); update any provider-specific
  links or attribution displayed on the detail card.

### 5. Add the home-page experience

Add a home data loader to
[`homeAPI.js`](./src/Components/homeAPI.js) or your movie provider module for
curated/featured movies, and use
[`Home.jsx`](./src/Pages/Home.jsx) for loading, errors, retry, card selection,
and modal navigation. Register custom genre artwork in `customImages` if used;
style the section in [`Home.css`](./src/Pages/Home.css).

Don't just insert `movies` into Home's existing `category` object:
`FeaturedCategoryBlock` and `CategoryBlock` currently assume their category is
music or games, and `getHomeSearchState` only handles those two. Either add
explicit movie handling to those components or render a separate Movies block,
as the book sections do. Make home cards construct the same search state
accepted by the movie provider, and pass their full catalog identity to
`FullCard`. Add or update a featured section only if your loader and the row UI
agree on the returned shape.

### 6. Verify the whole journey

- Run `npm run lint` and `npm run build`; add focused tests using existing
  tooling if available. Exercise the provider adapter with successful,
  empty, malformed, rate-limited, and aborted responses.
- In the browser check form validation and suggestions, one and multiple
  filters, results, paging/retry, missing images, full-card details, related
  cards, back/close, external links, and “See Similar Results” from both home
  and results. Check movie/TV identity collisions and mobile layout.
- Test from a GitHub Pages-style base path as well as local development, and
  update [`README.md`](./README.md), provider setup/attribution, and
  [`PatchNotes.jsx`](./src/Pages/PatchNotes.jsx) when the feature ships.

## Detailed file guide

### Project root and deployment

- [`README.md`](./README.md) — project story, API notes, source-layout overview,
  GitHub Pages setup, Cloudflare Worker deployment, caching notes, and security
  cautions for credentials. This is the operational setup reference.
- [`PROJECT_CHEATSHEET.md`](./PROJECT_CHEATSHEET.md) — this guide: code paths,
  responsibilities, and change recipes.
- [`package.json`](./package.json) — npm scripts and dependencies. Use
  `npm run dev`, `npm run build`, `npm run lint`, and `npm run preview`.
  Dependencies include React/React DOM, React Router, Vite, ESLint, font packages,
  Simple Icons, and Wrangler.
- [`package-lock.json`](./package-lock.json) — exact dependency resolution for
  repeatable installs (`npm ci`). Normally update through npm when dependencies
  change; do not hand-edit it.
- [`vite.config.js`](./vite.config.js) — React plugin and deploy base path.
  `VITE_BASE_PATH` is normalized to end in `/`, which lets assets and routes work
  under GitHub Pages project paths as well as `/`.
- [`eslint.config.js`](./eslint.config.js) — ESLint flat config for JS/JSX,
  React Hooks, and React Fast Refresh. It ignores `dist/`.
- [`.gitignore`](./.gitignore) — excludes dependencies, build output, local
  environment files, Wrangler state, logs, and editor/system files. Keep
  credentials such as `.env` and `worker/.dev.vars` untracked.
- [`index.html`](./index.html) — document metadata, app title, favicon and Apple
  touch-icon references, viewport configuration, and the `#root` mount node.
- [`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml) — builds on
  pushes to `main` or manual dispatch using Node 22 and `npm ci`; configures the
  Pages base path, passes the IGDB Worker URL Actions variable, uploads `dist`,
  and deploys to GitHub Pages.

### Runtime and shared styles

- [`src/main.jsx`](./src/main.jsx) — React entry point. Uses `StrictMode`,
  `createRoot`, and `HashRouter`; imports the global stylesheet before `App`.
- [`src/App.jsx`](./src/App.jsx) — route table for `/`, `/form`, `/results`, and
  `/patch-notes`; imports the app fonts; scrolls on route changes; and supplies
  page/category context to the error boundary.
- [`src/index.css`](./src/index.css) — global defaults: dark page, box-sizing,
  full-width layout, scrollbar theme, media max-width, and a larger-screen root
  font adjustment.

### Pages and their CSS

- [`src/Pages/Home.jsx`](./src/Pages/Home.jsx) — home-page composition. Renders
  the sticky brand/navigation, synchronized background/hero video, featured
  music/game/book sections, music/game category grids, book type/shelf switchers,
  result/detail modals, retry states, and footer link to Patch Notes. Its local
  helper functions turn clicked cards into the same result-state shape the form
  uses.
- [`src/Pages/Home.css`](./src/Pages/Home.css) — home hero/video, sticky header,
  featured carousels, category and book shelves, cards, dividers, footer,
  breakpoints at 800px/480px/1920px, and reduced-motion behavior.
- [`src/Pages/Form.jsx`](./src/Pages/Form.jsx) — data-driven form renderer.
  Reads `FORM_OPTIONS`, tracks category/subcategory/subfield, checkboxes, typed
  items, autocomplete and retry state, validates submissions, and navigates to
  results with structured state. Provider suggestions are debounced and
  cancellable. The Books branch uses book-type/search-mode fields and can retain
  a selected provider record's ID; game fields include an adult-only opt-in
  where applicable.
- [`src/Pages/Form.css`](./src/Pages/Form.css) — form shell, category controls,
  dynamic field groups, autocomplete dropdown, selected-item chips, errors,
  buttons, and mobile/portrait layout.
- [`src/Pages/Results.jsx`](./src/Pages/Results.jsx) — executes a search when
  router state changes, cancels stale fetches, shows a loading screen/error
  state, renders grouped or flat results, summarizes selected game filters,
  supports per-group load-more/show-less and retries, and opens the full card.
  Initial result page size is 30. Pagination is provider-specific: games/books
  carry page/request info in each group; music uses group pagination metadata.
- [`src/Pages/Results.css`](./src/Pages/Results.css) — results background,
  animated loading screen, game-filter summary, group/source-item/card grids,
  same-title album variant, paging controls, and responsive/reduced-motion
  adjustments.
- [`src/Pages/PatchNotes.jsx`](./src/Pages/PatchNotes.jsx) — content data and
  rendering for grouped current updates, dated archive, paused-updates note, and
  external social links. Edit the arrays here to change the notes themselves.
- [`src/Pages/PatchNotes.css`](./src/Pages/PatchNotes.css) — patch-notes layout,
  update panels, archive, social links, and narrow-screen spacing.

### Shared components, form data, caching, and errors

- [`src/Components/form.js`](./src/Components/form.js) — `FORM_OPTIONS`, the
  declarative source of category/subcategory/field labels, option values, text
  placeholders, nested modes, and suggestion types. Music and game form choices
  live here. It imports book configuration from `bookOptions.js`.
- [`src/Components/books/bookOptions.js`](./src/Components/books/bookOptions.js)
  — `BOOK_TYPES`: labels and supported genres, starter authors, and series for
  standard books, comics/graphic novels, and manga. Used by both form and home
  shelves.
- [`src/Components/itemResults/apiFetcher.js`](./src/Components/itemResults/apiFetcher.js)
  — central dispatcher. Routes search requests to music, games, or books;
  suggestion types to their provider; and re-exports pagination helpers used by
  Results. Add a provider dispatch here if introducing a wholly new media type.
- [`src/Components/catalogCache.js`](./src/Components/catalogCache.js) —
  browser localStorage cache for validated successful catalog values. Entries
  expire after 24 hours; the cache caps entry count and total size and evicts old
  entries. Invalid/error responses and tokens are not cached. If storage is
  unavailable/full, requests proceed and a warning is logged.
- [`src/Components/requestQueue.js`](./src/Components/requestQueue.js) — shared
  queued-request limiter and `fetchWithTimeout`. Queue tasks can be cancelled
  while waiting; fetch timeouts abort their request and report a timeout error.
- [`src/Components/ApiError.jsx`](./src/Components/ApiError.jsx) — common
  user-facing API errors. Identifies providers/status classes, gives recovery
  suggestions, shows alternatives and maintenance note, and optionally renders
  retry. Also exports the maintenance and alternative-media notes.
- [`src/Components/ApiError.css`](./src/Components/ApiError.css) — shared full
  and compact error panel styles, retry button, and page-error layout.
- [`src/Components/PageErrorBoundary.jsx`](./src/Components/PageErrorBoundary.jsx)
  — React class error boundary for rendering exceptions. Logs the component
  stack and offers a home link rather than leaving a blank page.

### Home-page data and shared media utilities

- [`src/Components/homeAPI.js`](./src/Components/homeAPI.js) — home-page data
  coordinator and custom artwork registry. `customImages` maps media names and
  genres to `public/imgs` assets; `getCustomImage` resolves paths against Vite's
  base URL. Music home lists are curated by arrays in `fetchHomeMusicContent`;
  featured music is based on iTunes US charts. Game home lists are curated by
  genre/game/platform ID arrays in `fetchHomeGameContent`; featured game lists
  use IGDB rating counts and cache home data. It also contains Spotify token and
  artist-image fallback/identity helpers. If adding a curated home card or
  artwork, start here.
- [`src/Components/fullCard/utility.js`](./src/Components/fullCard/utility.js)
  — shared normalization and display helpers: item-type fallbacks, high-res
  Apple artwork URLs, display/date/duration formatting, HTML-to-plain-text
  excerpts, music release and track-credit parsing, and the common metadata list
  (`getItemDetails`). It imports the shared game placeholder from game results.
  **Fallback paths are code contracts:** album/artist/song/game defaults are
  referenced under `public/imgs/`; if moving those assets, change these paths
  too.
- [`src/Components/fullCard/artistCredits.js`](./src/Components/fullCard/artistCredits.js)
  — splits comma/ampersand/slash/“and” artist credits while protecting names
  such as “Tyler, The Creator.” Used to identify credited artists consistently.
- [`src/Components/ApiError.jsx`](./src/Components/ApiError.jsx) — also used
  within page and modal flows; avoid duplicating provider error wording in
  individual pages.

### Provider search and home content

#### Music

- [`src/Components/itemResults/music/musicResults.js`](./src/Components/itemResults/music/musicResults.js)
  — music suggestions, search orchestration, result normalization, filtering,
  recommendations, and pagination. iTunes is the main catalog. Genre searches
  produce artist, album, and song groups; results are normalized/deduplicated
  and song selections are diversified by artist and album. Similar artists are
  ranked from shared track credits/collaborators rather than a Last.fm score.
  Similar albums use related artists and MusicBrainz style tags, then validate
  full-album releases and optional length filters. If no related-artist albums
  are found, clearly labeled genre albums or other albums by the same artist
  may be shown instead; provider errors can still prevent results. A separate group can show
  albums with the same title by different artists. Similar-song searches
  resolve the selected track and offer other tracks in its genre. Artist/album
  identities are retained where available so detail requests don't rely only
  on names. Update this file for music result logic and its paging behavior.
- [`src/Components/fullCard/music/mediaAPI.js`](./src/Components/fullCard/music/mediaAPI.js)
  — raw music-service adapters. Includes iTunes search/lookup, Wikipedia
  summaries, optional Spotify album/search data, Deezer artist images and
  related artists (queued JSONP with cooldown/retry), and MusicBrainz labels,
  album tags, and recording credits (paced and cached). Use this layer for
  provider endpoint/response behavior; keep recommendation or UI policy in
  `musicResults.js` / `useItemDetails.js`.
- [`src/Components/fullCard/music/appleCatalog.js`](./src/Components/fullCard/music/appleCatalog.js)
  — shares and spaces browser requests to Apple, cancels unused work, and pauses
  uncached requests briefly after a 403 or 429. Successful responses use the
  shared catalog cache; the queue and cooldown are per browser tab.

#### Games

- [`src/Components/itemResults/games/gameResults.js`](./src/Components/itemResults/games/gameResults.js)
  — browser-side IGDB Worker client and game search logic. Validates Worker
  responses, caches and paces requests, builds genre/platform/company/ESRB
  filters, formats shared game items, handles suggestions, related-title
  searches, console-family exclusivity, adult-content filtering, and paged
  groups. “Any” is a UI value rather than an IGDB filter; ESRB and platform
  labels are translated before requests. To fix a game request, check both this
  file and the matching Worker route.
- [`src/Components/itemResults/games/platformIds.js`](./src/Components/itemResults/games/platformIds.js)
  — IGDB numeric IDs grouped into PlayStation, Xbox, Nintendo, PC, Mobile, iOS,
  and Android families. `isGameExclusiveToPlatforms` fails closed if platform
  data is absent/malformed, and checks that every listed platform is allowed.
- [`src/Components/itemResults/games/gameGenreDescriptions.js`](./src/Components/itemResults/games/gameGenreDescriptions.js)
  — fallback prose and aliases for game genre cards when IGDB doesn't provide a
  description.
- [`src/Components/itemResults/games/consoleDescriptions.js`](./src/Components/itemResults/games/consoleDescriptions.js)
  — fallback descriptions for console families and the wording that can append
  IGDB details for a representative hardware model.

#### Books and manga

- [`src/Components/itemResults/books/bookResults.js`](./src/Components/itemResults/books/bookResults.js)
  — Open Library adapter and most book/comic flows: query construction,
  request pacing/cache validation, work/author normalization, author portraits,
  home-shelf previews, suggestions, featured lists, series previews, genre and
  author result groups, similar-by-subject results, and pagination. This is the
  first stop for standard books and comics.
- [`src/Components/itemResults/books/mangaResults.js`](./src/Components/itemResults/books/mangaResults.js)
  — AniList GraphQL adapter and manga-specific flows: Japanese manga/one-shot
  validation, title/creator searches and suggestions, finished-manga featured
  list, author works, genre and recommendation results, related entries, home
  shelf images, and pagination. Manga is routed here by `bookResults.js`.
- [`src/Components/itemResults/books/authorImages.js`](./src/Components/itemResults/books/authorImages.js)
  — verifies candidate author photos load before author cards are presented as
  selectable identities; rejects missing/placeholder URLs and respects aborts.
- [`src/Components/books/PhotoCredit.jsx`](./src/Components/books/PhotoCredit.jsx)
  — renders attribution and license links for verified Wikimedia author
  portraits; links stop clicks bubbling to the card.
- [`src/Components/books/PhotoCredit.css`](./src/Components/books/PhotoCredit.css)
  — small, centered credit typography and link treatment.
- [`src/Components/fullCard/books/bookDetails.js`](./src/Components/fullCard/books/bookDetails.js)
  — Open Library work/edition/author/series detail fetches. Captures partial
  failures by section, chooses a useful edition record, and returns a normalized
  detail object for the modal.
- [`src/Components/fullCard/books/authorBiography.js`](./src/Components/fullCard/books/authorBiography.js)
  — chooses catalog biography text or a Wikipedia biography corroborated by
  author identity, birth year, or known works. Falls back to a clear unavailable
  message rather than guessing between people with similar names.

### Full-card detail UI and service links

- [`src/Components/fullCard/fullCard.jsx`](./src/Components/fullCard/fullCard.jsx)
  — modal stack, selected-card identity, body scroll lock/restore, and song
  preview player. Clicking linked works/tracks opens another card in the stack;
  close/back controls preserve the underlying page position.
- [`src/Components/fullCard/useItemDetails.js`](./src/Components/fullCard/useItemDetails.js)
  — shared detail-loading hook. Branches by item type to fetch game data/series,
  book or author records, or music metadata/tracklists/credits. It tracks item
  identity so stale responses don't overwrite a different card, handles retries,
  and combines fetched values with the selected search result.
- [`src/Components/fullCard/ModalContentParts.jsx`](./src/Components/fullCard/ModalContentParts.jsx)
  — reusable modal renderers: metadata rows, linked album detail from a song,
  related-item sections, album tracklist, and external/internal actions. Add a
  new type of related list here if data is already available in `displayItem`.
- [`src/Components/fullCard/Modal.css`](./src/Components/fullCard/Modal.css)
  — modal and stacked-card visuals, audio preview, metadata, lists, provider
  actions, responsive phone/tablet behavior, safe-area spacing, and reduced
  motion. The mobile modal becomes a full-screen detail view.
- [`src/Components/fullCard/music/MusicProviderLink.jsx`](./src/Components/fullCard/music/MusicProviderLink.jsx)
  — accessible music-service chooser. Builds search links for YouTube Music,
  Apple Music, Spotify, Deezer, and SoundCloud; preserves direct Apple/Spotify
  links when the supplied URL belongs to that service.
- [`src/Components/fullCard/music/MusicProviderLink.css`](./src/Components/fullCard/music/MusicProviderLink.css)
  — shared music/book provider dialog, option rows, focus states, and reduced
  motion.
- [`src/Components/fullCard/books/BookProviderLink.jsx`](./src/Components/fullCard/books/BookProviderLink.jsx)
  — book-service chooser for Open Library, OverDrive/Libby, Project Gutenberg,
  Google Books, and Bookshop.org; adds VIZ for manga. Includes focus handling
  and title/author search construction.
- [`src/Components/fullCard/books/BookProviderLink.css`](./src/Components/fullCard/books/BookProviderLink.css)
  — book-specific accent colors and detail text; reuses the music provider
  dialog's shared layout.

### Cloudflare Worker for IGDB

- [`worker/index.js`](./worker/index.js) — server-side IGDB API adapter. Validates
  and translates browser query parameters into IGDB queries; formats games,
  ESRB ratings, dates, covers, genres, and companies; serves games, company,
  genre, platform, and game-series routes. A Durable Object serializes IGDB
  requests, spaces them by 300ms, caches the Twitch OAuth token, and never sends
  the client secret to the browser. The public Worker also handles CORS, edge
  caching, input bounds, and HTTP errors.
- [`worker/wrangler.jsonc`](./worker/wrangler.jsonc) — Wrangler entry point,
  compatibility date, Durable Object binding, and initial SQLite-class
  migration. Secrets are configured separately with Wrangler; don't put secret
  values in this file.

## Public media inventory

Files in `public/` are served as static URLs and copied into the build. Use
`import.meta.env.BASE_URL` (or `getCustomImage`) when constructing paths so
GitHub Pages subpaths work.

- [`public/imgs/SMM.png`](./public/imgs/SMM.png) — brand icon used in the home
  header.
- [`public/imgs/SMM.mp4`](./public/imgs/SMM.mp4) — home hero/background video.
  `SMM.mov` is an alternate video asset; [`public/imgs/Show Me.gif`](./public/imgs/Show%20Me.gif)
  is an animated image asset.
- `public/imgs/Default [Albums].png`, `Default [Artists].png`,
  `Default [Songs].png`, and `Default [Games].png` — media-type fallbacks;
  `utility.js` and game code reference these names.
- `public/imgs/Books/Default [Books].png` and
  `public/imgs/Books/Default [Authors].png` — book and author fallbacks.
- `public/imgs/Music/` — ten genre illustrations: Alternative, Blues, Country,
  Hip-Hop, Indie, Jazz, Metal, Pop, R&B, and Rock. Their name-to-path mapping is
  in `homeAPI.js`.
- `public/imgs/Games/` — ten genre illustrations: Action, Adventure, Casual,
  Fighting, Indie, Platformer, Racing, Shooter, Simulation, and Sports.
- `public/imgs/Books/Standard Books/` — ten genre illustrations: Adventure,
  Biography, Fantasy, Historical Fiction, Horror, Literary Fiction, Mystery,
  Romance, Science Fiction, and Thriller.
- `public/imgs/Books/Comics & Graphic Novels/` — ten genre illustrations:
  Adventure, Crime, Fantasy, Historical History, Horror, Humor, Memoir,
  Mystery, SH (Superheroes), and Science Fiction.
- `public/imgs/Books/Manga/` — ten genre illustrations: Action, Adventure,
  Comedy, Fantasy, Historical Fiction, Horror, Mystery, Romance, Science
  Fiction, and Sports.
- [`public/apple-touch-icon.png`](./public/apple-touch-icon.png),
  [`public/favicon-32x32.png`](./public/favicon-32x32.png),
  [`public/favicon-48x48.png`](./public/favicon-48x48.png),
  [`public/favicon.ico`](./public/favicon.ico), and
  [`public/icon-192.png`](./public/icon-192.png) — browser and home-screen icons
  referenced in `index.html`.
- [`public/.nojekyll`](./public/.nojekyll) — tells GitHub Pages not to process
  the static output with Jekyll.
- [`public/vite.svg`](./public/vite.svg) — Vite starter asset; not part of the
  main Show Me More experience.

When adding an image, put it in the appropriate `public/imgs` subfolder and
update `customImages` (or the relevant fallback constant) if code needs to find
it by name. Adding an image alone does not add a new search option: update the
form/catalog data as well.

## Practical development notes

- Start the UI with `npm run dev`; run `npm run build` for a production build and
  `npm run lint` for ESLint.
- For game API issues, verify `VITE_IGDB_WORKER_URL` points to a deployed or
  locally-running Worker. The Worker needs `IGDB_CLIENT_ID` and
  `IGDB_CLIENT_SECRET` as Wrangler secrets (or local `worker/.dev.vars`).
- Vite `VITE_` variables are included in browser code. Do not put Twitch or
  Spotify client secrets in them. The README describes the deployment setup and
  the current Spotify client-credentials limitation.
- Browser catalog data is cached per visitor for up to 24 hours. Clearing the
  site's local storage removes it. Successful Worker responses can also be
  cached at Cloudflare's edge.
- Keep provider data normalized at the provider boundary. The home, results,
  and modal components expect shared fields such as `id`, `name`/`title`,
  `type`, `imageUrl`, and provider-specific IDs for follow-up details.
- If adding a new media family, expect coordinated changes: form options,
  suggestion dispatch, result dispatch, result presentation/navigation, home
  section data/rendering, detail loading, fallback artwork, and CSS. A new
  backend/API may also need deployment configuration and documentation.
