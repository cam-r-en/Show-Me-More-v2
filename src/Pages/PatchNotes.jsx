import { Link } from "react-router-dom";
import "./PatchNotes.css";

const patchNoteSections = [
  {
    title: "Book Discovery",
    updates: [],
  },
  {
    title: "Music Discovery",
    updates: [
      "All music cards include an external link to Genius for lyrics and other annotations.",
      "'E' symbol included for any explicit songs.",
      "Fewer Apple Music (iTunes) errors: repeated requests are now shared, spaced out, and cancelled when you type a new search, with a short pause after Apple refuses a request.",
      "Searched items stay visible if a provider fails partway through a search.",
      "Every curated home-page album, including IGOR, now returns results for Show Similar Results.",
      "When no related-artist albums are found, clearly labeled albums from the same genre or by the same artist are shown instead.",
      "Same-title album lookups failing no longer discards the recommendations that did load.",
    ],
  },
  {
    title: "Game Discovery",
    updates: [
      "Game card images contain complete game covers.",
      "Replaced GTA V and Fortnite with GTA VI and Left 4 Dead"
    ],
  },
  {
    title: "Interface & Usability",
    updates: [
      "The results page now shows only the dedicated loading screen while searching, instead of a partial page with a \"Finding recommendations...\" message.",
      "Opening a full card from inside another card on the home page now opens the correct item.",
    ],
  },
];

const olderUpdates = [
  {
    date: "December 5, 2026 - December 6, 2026",
    updates: [
      "Book content (standard, comics, and manga) added to the site.",
      "Improved and optimized searching for music artists.",
      "Replaced RAWG with IGDB for improved game results and avoid requests overtally.",
      "Replaced Spotify with Deezer for proper artists cards.",
      "Replaced Last.fm with iTunes and Wiki for all music information.",
      "Implemented caching for faster loading and less likely chance of errors.",
      "Added loading screens and animations.",
      "Featured content for more interaction.",
      "Retry button for any encountered errors.",
    ],
  },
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
        <p className="patchNotesIntro">[Last Updated: December 12, 2026]</p>
      </header>

      <div className="patchNotesContent">
        {/*
        <section className="patchNotesSection patchNotesPause">
          <h2>Updates Paused</h2>
          <p> Gonna come back to this whenever I can. </p>
        </section>
        */}
        {patchNoteSections.map((section) => (
          <section className="patchNotesSection" key={section.title}>
            <h2>{section.title}</h2>
            {section.updates.length > 0 ? (
              <ul>
                {section.updates.map((update) => (
                  <li key={update}>
                    <span className="patchNotesNewBadge">NEW</span>
                    {update}
                  </li>
                ))}
              </ul>
            ) : (
              <ul className="patchNotesEmpty">
                No recent changes.
              </ul>
            )}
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
