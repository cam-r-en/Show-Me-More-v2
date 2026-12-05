import { Link } from "react-router-dom";
import "./PatchNotes.css";

const latestUpdates = [
  "Album overviews now require matching artist and album context in Wikipedia, including disambiguated self-titled album pages, instead of mistaking an artist biography for an album overview.",
  "Album cards and home-page searches now preserve the selected artist and iTunes collection ID, preventing same-title albums from opening the wrong details or tracklist.",
  "Similar-album results now end with an interactive list of exact-title full albums by other artists, styled as a “Same Name, Different Artist” section.",
  "Apple Music artwork now requests 1000x1000 images across home cards, search results, suggestions, and full cards.",
  "Added precise external-provider aliases for JAŸ-Z/JAY-Z and Young Jeezy/Jeezy, while preserving the original iTunes artist identity for top tracks and albums.",
  "Deezer's no-artwork placeholder is now ignored so artist cards can use Spotify or Wikipedia artwork, or the site's own fallback image.",
  "Corrected the displayed genre label from “R&b” to “R&B” without changing its search value.",
  "Game results now show a labeled summary of each selected genre, platform, developer or publisher, and age rating.",
  "Song cards backfill missing release dates from exact iTunes track matches and album release data when a track has no date.",
  "Expanded music discovery to include songs alongside artists and albums, with full song cards, square artwork, album links, and available release, credit, and label details.",
  "Added square music artwork and a custom song-preview player styled to match the cards; previews appear when Apple provides a clip.",
  "Added navigable Featured Music and Featured Games tabs to the home page, with current music charts and curated console and Steam game lists.",
  "Branded music-service links with service logos and colors, and improved external links for albums opened inside card stacks.",
  "Added stacked full cards for linked content, with back and close-current controls, close-all, layered and dimmed background cards, and full-screen focus on mobile.",
  "Game filters now apply checkbox state directly, and narrow-screen choices no longer shift when selected, keeping touch targets stable.",
];

const patchNoteSections = [
  {
    title: "Music Discovery",
    updates: [
      "Replaced Last.fm-dependent music lookups with iTunes for artist and album catalog data, and Wikipedia for descriptions and biographies.",
      "Improved artist identity matching to reduce duplicate stage-name and real-name entries, and filter out artists without qualifying original releases.",
      "Kept artist genres labeled as genres in full-card details instead of repeating them as an artist credit.",
      "Updated artist recommendations to use music credits and album recommendations to combine related artists with album-specific style tags.",
      "Filtered live, compilation, single, EP, and alternate-edition releases from standard album highlights.",
      "Added complete album tracklists with track durations and featured-artist credits, showing tracks credited to the album's artist and falling back to Spotify when iTunes' track listing is incomplete.",
      "Expanded music genre searches with separate artist, album, and song recommendations, and diversified song lists across artists and albums.",
      "Improved artist artwork across home and result cards with square, centered crops, Deezer images, and Spotify, Wikipedia, and placeholder fallbacks; paced and cached lookups so more results can load artwork reliably.",
      "Improved Wikipedia artist bio matching for punctuation and alternate spellings, and expanded candidate searches while checking music context to avoid unrelated pages.",
      "Improved album Wikipedia matching with artist-and-album context and self-titled album disambiguation to avoid showing an artist biography as an album overview.",
      "Added exact-title album matches by other artists below similar-album recommendations, with clickable cards that show each artist.",
      "Preserved iTunes collection IDs and original artist identities through home-page album searches and artist cards so same-title albums resolve correctly and top tracks/albums remain available.",
      "Requested 1000x1000 Apple Music artwork throughout the app and ignored Deezer's blank artist-image placeholder in favor of provider artwork or the site's own fallback.",
      "Added exact external-provider name aliases for JAŸ-Z/JAY-Z and Young Jeezy/Jeezy, and standardized the visible R&B genre label without changing search values.",
      "Added a loading indicator while full-card details are still being fetched.",
      "Show the searched artist, album, or game separately before its recommendations, with clearer headings and paginated results.",
      "Added featured music on the home page with current US iTunes Store charts, chart-derived artists, and recent chart releases.",
      "Added a music-service chooser before opening tracks, albums, and artists on YouTube Music, Apple Music, Spotify, Deezer, or SoundCloud.",
      "Added album, release, writer, composer, lyricist, producer, and label details to song cards when MusicBrainz credits are available.",
      "Added record labels to artist and album cards when MusicBrainz provides them, and made song album covers open their full album cards.",
      "Song cards omit single-only releases from their album link while keeping EPs available.",
      "Home-page featured songs now open full detail cards before offering music-service links.",
    ],
  },
  {
    title: "Game Discovery",
    updates: [
      "Refined Similar Title recommendations to emphasize shared game tags and reduce weak matches.",
      "Exclude explicitly adult game content by default.",
      "Applied selected ESRB ratings as strict result filters across game, similar-title, and console-exclusive searches.",
      "Added an opt-in control for Adult Only games when choosing Mature or Any ratings, or searching for similar titles.",
      "Game result pages now show each selected filter in its own labeled subheading, including “Any” selections.",
      "Added console-family exclusive searches, including separate results for selected consoles and Mobile discovery.",
      "Added related games to game details and popular exclusive games to console details.",
      "Added fallback artwork for games that do not have a usable image.",
      "Added 2020s PlayStation, Xbox, and Nintendo Switch exclusive lists (PC releases allowed), plus an all-year popular Steam list, to the home page’s featured section.",
    ],
  },
  {
    title: "Interface & Usability",
    updates: [
      "Improved responsive layouts for the form, result cards, and full-card details on phone, tablet, and desktop screens.",
      "Kept form prompts as descriptive text instead of button-like labels, with accessible labels for text inputs and checkbox groups.",
      "Standardized form button and choice typography to Silkscreen, with bold active and selected states.",
      "Removed redundant form and results style overrides and corrected the results loading-dot animation timing.",
      "Updated result titles to wrap cleanly and stay centered; centered the searched-item subtitle and made its card more compact.",
      "Made album cover art square in full-card details and added a scrolling back control on smaller screens.",
      "Centered pairs of full cards and layered larger stacks like exposed pages, with previous-card navigation and a close-all control.",
      "Dimmed background cards, reset the previous card to the top when opening another, and made the focused card fill mobile screens.",
      "Reopen matching cards without removing the other open cards, animate cards when they return to the front, and close card stacks by clicking the backdrop.",
      "Centered mobile Load More and Show Less controls, and refreshed full-card details with dark-green panels, matching action buttons, and more desktop spacing around the close control.",
      "Replaced the old animated category divider with a lightweight, green CSS animation that follows the site’s visual style and respects reduced-motion settings.",
      "Improved home-page genre descriptions, including broader Alternative and dedicated Metal descriptions.",
      "Added a looping search-loading animation and clearer, site-styled API errors with recovery steps and retry actions.",
      "Improved muted inline video playback on mobile Safari and kept the home-page background and intro videos synchronized during playback and buffering.",
      "Reduced mobile media load by using one intro-video decoder on narrow screens and deferring offscreen artwork images.",
      "Fixed horizontal overflow on the home page and added the custom site icon.",
    ],
  },
  {
    title: "Patch Notes Page [Where You Are Now]",
    updates: [
      "Dedicated page detailing all updates made.",
      "All other socials and personal projects listed below.",
    ],
  },
];

const socialLinks = [
  { name: "GitHub", url: "https://github.com/cam-r-en" },
  { name: "Instagram", url: "https://www.instagram.com/dgtlwb.cam/" },
  { name: "LinkedIn", url: "https://www.linkedin.com/in/camren-henderson/" },
  { name: "YouTube", url: "https://youtube.com/@MxShortsy" },
  { name: "TikTok", url: "https://www.tiktok.com/@oneextracam" },
  { name: "Capiophobia", url: "https://cam-r-en.github.io/Capiophobia-v2/" },
];

export default function PatchNotes() {
  return (
    <main className="patchNotesPage">
      <header className="patchNotesHeader">
        <Link className="patchNotesBack" to="/">
          {"<-"} Back to Home
        </Link>
        <p className="patchNotesEyebrow">Show Me More</p>
        <h1>Patch Notes</h1>
        <p className="patchNotesIntro">
          The new things you might end up noticing after refreshing...
        </p>
        <p className="patchNotesIntro">[Last Updated: December 5, 2026]</p>
      </header>

      <div className="patchNotesContent">
        <section className="patchNotesSection latestPatchNotes">
          <h2>Latest Updates</h2>
          <ul>
            {latestUpdates.map((update) => (
              <li key={update}>
                <span className="patchNotesNewBadge">NEW</span>
                {update}
              </li>
            ))}
          </ul>
        </section>

        {patchNoteSections.map((section) => (
          <section className="patchNotesSection" key={section.title}>
            <h2>{section.title}</h2>
            <ul>
              {section.updates.map((update) => (
                <li key={update}>{update}</li>
              ))}
            </ul>
          </section>
        ))}

        <section className="patchNotesSection socialSection">
          <h2>Where Else to Find Me...</h2>
          <nav className="socialLinks" aria-label="Social profiles">
            {socialLinks.map((social) => (
              <a
                href={social.url}
                key={social.name}
                target="_blank"
                rel="noreferrer"
              >
                {social.name}
              </a>
            ))}
          </nav>
        </section>
      </div>
    </main>
  );
}
