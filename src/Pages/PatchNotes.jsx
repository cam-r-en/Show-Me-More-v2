import { Link } from "react-router-dom";
import "./PatchNotes.css";

const patchNoteSections = [
  {
    title: "Book Discovery",
    updates: [
      "Book genre searches were improved to return better-matched results for standard books, comics, and manga.",
      "If some author images or book covers fail to load, a short message appears with a Try again button.",
      "Book, comic, and manga genre cards now use custom artwork on the home page.",
      "Featured Books highlights hidden gems, superhero comics, and completed manga.",
      "Explore standard books, comics and graphic novels, or manga in the new Books section.",
      "Search by genre, author, or similar title. Choose from the lists or type your own; book and author suggestions help you pick the right match.",
      "Browse genres, authors, and popular series on the home page, with covers and previews when available.",
      "Book and author cards show available descriptions, biographies, works, and related series. Book cards can also show details from a catalog edition.",
      "Author searches show matching profiles and their works, including multiple matches when people share a name.",
      "Author photos can use verified Wikimedia portraits when catalog photos are missing, with photo credits shown on the card.",
      "Book cards offer a choice of book services, including VIZ for manga; availability varies by service and region.",
      "Standard book and comic suggestions use shared subjects from Open Library; manga recommendations and related titles come from AniList.",
      "Series previews show a selection of matches rather than a complete list, and missing catalog details are clearly indicated.",
      "Book previews and details show loading or error messages when needed, with a way to retry.",
    ],
  },
  {
    title: "Music Discovery",
    updates: [
      "Artists whose names contain a comma, like Tyler, The Creator, now appear as one card instead of being split in two.",
      "Music cards are still not perfect: some artists may be missing a photo, biography, tracks, or albums, especially when many artists share a name.",
      "Artist identities are now confirmed through Apple Music, Wikidata, and Wikipedia, and shared tracks help identify featured artists. Details are shown only when they can be confirmed.",
      "Artists that can't be confirmed stay visible without borrowed details, and releases load by Apple Music artist with status messages and a retry option.",
      "Artists with the same name keep separate Apple Music identities. Artwork is checked against releases when possible, and uncertain details are left out.",
      "Deezer requests are shared and spaced out, with retries and a short pause after repeated failures.",
      "Large genre searches process requests in smaller groups and stop scheduling more work when you leave the results page.",
      "Artist biographies and album overviews are matched more carefully, including for self-titled albums.",
      "Album searches and cards keep the selected artist and album, and show other albums with the same name.",
      "Similar album searches no longer stop when an artist's name matches multiple catalog entries.",
      "Album covers use higher-quality artwork, and missing artist images use the site's fallback instead of Deezer's placeholder.",
      "Improved matching for JAY-Z and Jeezy without changing their Apple Music identities, and corrected the R&B label.",
      "Added song discovery, song details and previews, more credits and labels, and improved missing release dates.",
      "Added featured music, a music-service chooser, and improved links from song and album cards.",
      "Expanded genre searches to include artists, albums, and songs, and improved album tracklists.",
    ],
  },
  {
    title: "Game Discovery",
    updates: [
      "Game discovery now uses IGDB instead of RAWG for searches, game details, covers, and home-page content.",
      "Game genre cards now include descriptions, and console cards include family overviews and available IGDB descriptions for specific models.",
      "Similar-title searches use IGDB's related games, while series searches use its collections; available matches depend on catalog coverage.",
      "Featured games are ranked by IGDB rating counts. The PC list is not limited to Steam, and console exclusivity depends on IGDB's platform information.",
      "Game requests are cached and paced through a secure service, and errors explain when the service is unavailable or limiting requests.",
      "Failed or partially loaded home sections show an explanation and retry option, and pending searches stop when you leave or a search fails.",
      "Game results show the filters you selected, and filter checkboxes are more reliable on mobile.",
      "The home page features console and PC game lists.",
    ],
  },
  {
    title: "Interface & Usability",
    updates: [
      "The site icon now appears on every page, including the home page on mobile Safari, and its background is transparent instead of white. You may need to refresh or re-add a home-screen shortcut to see it.",
      "Music, game, and book catalog results are saved in your browser for up to a day, helping reduce repeated requests. Clearing site data removes saved searches and results.",
      "Closing a full card keeps your place on the page without scrolling back from the top.",
      "Search and page errors identify the affected area when possible and suggest other sections, including books, to try.",
      "Error messages now include a friendly reminder that the site may be receiving updates.",
      "Search loading screens cycle through playful messages and periodically show a smaller explanation; full cards show animated loading dots.",
      "Featured sections are more compact, with category navigation and scrollable cards.",
      "Linked full cards stack together, with back and close controls and a mobile-friendly layout.",
      "Patch notes now group recent changes by category and keep earlier updates in a dated archive.",
    ],
  },
];

const olderUpdates = [
  {
    date: "December 4, 2026",
    updates: [
      "Improved artist images and biographies, album credits, and music search reliability.",
      "Added stricter game age filters and an opt-in for Adult Only games.",
      "Refreshed the interface, form controls, result cards, loading indicators, and error messages.",
      "Improved video playback and performance on mobile and Safari.",
    ],
  },
  {
    date: "December 3, 2026 and earlier",
    updates: [
      "Moved music discovery to iTunes and Wikipedia, with improved recommendations, artist matching, and album tracklists.",
      "Improved game recommendations and added console-exclusive searches, related games, and fallback artwork.",
      "Improved responsive layouts, search results, artwork, genre descriptions, and home-page overflow.",
      "Added the site icon and the original Patch Notes page.",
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
        <p className="patchNotesIntro">[Last Updated: December 6, 2026]</p>
      </header>

      <div className="patchNotesContent">
        <section className="patchNotesSection patchNotesPause">
          <h2>Updates Paused</h2>
          <p> Gonna come back to this whenever I can. </p>
        </section>

        {patchNoteSections.map((section) => (
          <section className="patchNotesSection" key={section.title}>
            <h2>{section.title}</h2>
            <ul>
              {section.updates.map((update) => (
                <li key={update}>
                  <span className="patchNotesNewBadge">NEW</span>
                  {update}
                </li>
              ))}
            </ul>
          </section>
        ))}

        <details className="patchNotesSection patchNotesArchive">
          <summary>All Older Changes</summary>
          <p>Earlier changes, grouped by the dates they were documented.</p>
          {olderUpdates.map((group) => (
            <section className="patchNotesArchiveGroup" key={group.date}>
              <h3>{group.date}</h3>
              <ul>
                {group.updates.map((update) => (
                  <li key={update}>{update}</li>
                ))}
              </ul>
            </section>
          ))}
        </details>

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
