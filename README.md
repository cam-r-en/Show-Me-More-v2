# Show Me More
A little more than what you're actually looking for

# Camren Henderson
Solo Designer, Prototyper, and API Handler (UI/UX Lead)

# Timeline
The idea of this project spawned from a college course that taught the fundamentals of web development, including HTML, CSS, JS, and React (with a little bit of backend programming included as well). I moved away from this project after completing the course, but decided to come back to it in between finishing college and focused more on it after graduating in September 2026. 

## Design & Prototyping
### Figma
- The original and updated UI design of the webpage was based on the wireframe.
- The Figma project was originally an assignment apart of the class, but I went back to update the project for a more improved look.
- Project Link: (https://www.figma.com/design/jxqz0bvuwVWRqm5qqjYqam/Show-Me-More?node-id=1-2564&t=puBXnuNzmy0ahBg2-1)
### React.js
- Home page begins with introductory video and a preview of content that can be found throughout the site
- Uses JavaScript form component to create the Form page, which allows users to search for more specific types of content
- All API result content grabbed with respective JavaScript components 
- All result cards provide more descriptive details about the item they click
    - Initial card display includes item picture and name
    - Extra details include genres, tags, overview, duration, release date, etc.
    - All details grabbed by respective APIs
- Currently includes games, music, and books
    - Music components are properly implemented, but games still need to be worked on
    - Due to API restrictions certain content cannot be displayed properly 
### APIs
_1. iTunes Search & Wikipedia_
  - Provide music catalog search, genres, album artwork, and descriptions without an API key
  - Artist and album recommendations are based on shared genres, not Last.fm similarity scores
  - Artist releases use the selected Apple Music artist ID. Credit-based recommendations can also identify an artist when exactly one searched candidate's catalog includes the same credited track; search results may not include every namesake. For ambiguous or credit-based cards, Wikidata must explicitly link the Apple ID before its Wikipedia biography and portrait are used. Deezer artwork can also be corroborated by matching multiple releases or tracks. Missing or conflicting links leave details unavailable rather than guessing.

_2. Spotify_
  - Optional fallback for artist images
  - The browser-based client-credentials flow needs a secure backend or Authorization Code with PKCE before public deployment

_3. RAWG_
  - The foundation for all gaming content discovered on the site
  - Grabs all appropriate details including:
      - Names/Titles
      - Genres
      - Release Years
      - Overviews
      - etc.

_4. Open Library_
  - Provides standard book and comic/graphic novel searches and cover images without an API key.
  - The book form offers separate genre, author, and similar-title searches; author searches also accept typed names. Genre searches display each selected genre in its own independently paginated section.
  - Author searches show matching Open Library author records with loadable photos and their works; multiple matching records are shown when a name is ambiguous.
  - When Open Library has no author photo, a Wikimedia portrait may be used if the catalog record links to the same Wikidata identity; photo credits are displayed in the full card.
  - Book cards show available work descriptions, linked authors, and series entries. Publishing details and contributor credits are from one linked catalog edition, not necessarily every edition. Author cards show available biographical details and works.
  - Author descriptions prefer Wikipedia when a name and a birth year or known work corroborate the match. Otherwise, cards use suitable catalog prose or say when a fuller biography is unavailable.
  - Series searches show up to six matching titles as a compact preview. These matches may include related works and are not a complete series listing.
  - Home-page genre cards use custom artwork; series cards show book covers and author cards show catalog portraits when available, or an author placeholder. Opening a pictured author uses that same catalog record for details and results. Requests are paced, and partial failures can be retried.
  - Featured Books includes fiction rated at least 4/5 with 10–100 Open Library ratings, superhero comics sorted by Open Library reading-log activity, and popular finished manga from AniList. Finished manga with an unfinished direct manga sequel are excluded; further relationships may be incomplete.
  - Book and author text inputs offer catalog suggestions; title searches can include an author (for example, `Batman by Alan Moore`). Suggestions use matching edition titles and covers when available, and selecting one keeps its catalog identity.
  - Book cards link to searches on Open Library, OverDrive/Libby, Project Gutenberg, Google Books, and Bookshop.org; manga cards also include VIZ. Availability, lending eligibility, pricing, and regions vary by service and title.
  - Similar results are based on shared catalog subjects, not a recommendation score. Known series entries are excluded from recommendations, but incomplete catalog tags can lead to missing or misclassified matches.

_5. AniList_
  - Provides manga searches, creators, series relationships, and recommendations without an API key, including English, romanized, and Japanese titles.
  - Manga results are Japanese manga or one-shots. Author searches require a loadable creator photo. Creator names may use a different romanization, and the catalog may not contain every related work.
### Media
- All custom media created by me, including:
    - Introductory Video
    - Placeholder Images
    - Text Scrollers
    - etc.

## Soon To Be Added:
- [ ] More Media (TV, Movies, etc.)
- [ ] Proper backend so music images can properly appear

# React + Vite

## Source layout

- `src/Pages` contains the shared home, form, results, and patch notes pages.
- `src/Components/form.js` defines music and game form fields;
  `src/Components/books/bookOptions.js` defines book categories.
- `src/Components/itemResults/books`, `games`, and `music` contain the
  corresponding search providers. `apiFetcher.js` routes shared searches.
- `src/Components/fullCard/books` contains book details and biographies;
  `fullCard/music` contains music provider helpers and the service chooser.
  The remaining full-card components and utilities are shared across media.
- `src/Components/homeAPI.js` coordinates shared home-page content, and
  `requestQueue.js` provides shared request pacing and timeouts.
- `public/imgs` retains existing public image URLs.

## GitHub Pages

The site deploys to GitHub Pages when changes are pushed to `main` using
`.github/workflows/deploy.yml`. In the repository settings, select **Settings >
Pages > Build and deployment > GitHub Actions** as the Pages source.

Add the repository Actions variable `VITE_RAWG_API_KEY` to configure the
games feature in the Pages build. Music search uses public iTunes and Wikipedia
endpoints and does not require a Last.fm API key.

Successful catalog responses for music, games, and books are cached in each
browser's local storage for up to 24 hours. Search terms and results are stored
on the device; clearing site data removes them. Failed or invalid responses and
authentication tokens are not cached. Storage is bounded, so older entries may
be evicted sooner; unavailable or full storage can also cause requests to repeat.
First-time requests, changing searches, images, and uncached responses can still
contact providers. Each visitor has a separate cache; sharing one across visitors
would require a backend, since GitHub Pages only serves static files.

GitHub Pages serves static files and cannot protect the Spotify client secret.
The Spotify client-credentials flow currently used by the app needs a secure
backend token endpoint, or a browser-based Spotify Authorization Code with
PKCE flow, before Spotify API features can be safely enabled on the public
deployment. Do not add the Spotify client secret as a `VITE_` variable.

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Babel](https://babeljs.io/) (or [oxc](https://oxc.rs) when used in [rolldown-vite](https://vite.dev/guide/rolldown)) for Fast Refresh
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/) for Fast Refresh

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.
