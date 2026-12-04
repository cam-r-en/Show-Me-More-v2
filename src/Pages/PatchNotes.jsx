import { Link } from "react-router-dom";
import "./PatchNotes.css";

const patchNoteSections = [
  {
    title: "Music Discovery",
    updates: [
      "Replaced Last.fm-dependent music lookups with iTunes for artist and album catalog data, and Wikipedia for descriptions and biographies.",
      "Improved artist identity matching to reduce duplicate stage-name and real-name entries, and filter out artists without qualifying original releases.",
      "Kept artist genres labeled as genres in full-card details instead of repeating them as an artist credit.",
      "Updated artist recommendations to use music credits and album recommendations to combine related artists with album-specific style tags.",
      "Filtered live, compilation, single, EP, and alternate-edition releases from standard album highlights.",
      "Added album tracklists with track durations and featured-artist credits, corrected credits that incorrectly listed the album's main artist as a feature, and improved album metadata fallbacks.",
      "Improved artist artwork across home and result cards with square, centered crops, Deezer images, and Spotify, Wikipedia, and placeholder fallbacks; paced and cached lookups so more results can load artwork reliably.",
      "Improved Wikipedia artist bio matching for punctuation and alternate spellings, and expanded candidate searches while checking music context to avoid unrelated pages.",
      "Added a loading indicator while full-card details are still being fetched.",
      "Show the searched artist, album, or game separately before its recommendations, with clearer headings and paginated results.",
    ],
  },
  {
    title: "Game Discovery",
    updates: [
      "Refined Similar Title recommendations to emphasize shared game tags and reduce weak matches.",
      "Exclude explicitly adult game content by default.",
      "Applied selected ESRB ratings as strict result filters across game, similar-title, and console-exclusive searches.",
      "Added an opt-in control for Adult Only games when choosing Mature or Any ratings, or searching for similar titles.",
      "Added console-family exclusive searches, including separate results for selected consoles and Mobile discovery.",
      "Added related games to game details and popular exclusive games to console details.",
      "Added fallback artwork for games that do not have a usable image.",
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
        <p className="patchNotesIntro">[Last Updated: December 4, 2026]</p>
      </header>

      <div className="patchNotesContent">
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
