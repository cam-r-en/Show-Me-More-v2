import { Link } from "react-router-dom";
import "./PatchNotes.css";

const patchNoteSections = [
  {
    title: "Music Discovery",
    updates: [
      "Replaced Last.fm-dependent music lookups with iTunes for artist and album catalog data, and Wikipedia for descriptions and biographies.",
      "Improved artist identity matching to reduce duplicate stage-name and real-name entries, and filter out artists without qualifying original releases.",
      "Updated artist recommendations to use music credits and album recommendations to combine related artists with album-specific style tags.",
      "Filtered live, compilation, single, EP, and alternate-edition releases from standard album highlights.",
      "Added album tracklists with track durations and featured-artist credits, plus more complete album metadata fallbacks.",
      "Show the searched artist, album, or game separately before its recommendations, with clearer headings and paginated results.",
    ],
  },
  {
    title: "Game Discovery",
    updates: [
      "Refined Similar Title recommendations to emphasize shared game tags and reduce weak matches.",
      "Exclude explicitly adult game content by default.",
      "Added console-family exclusive searches, including separate results for selected consoles and Mobile discovery.",
      "Added related games to game details and popular exclusive games to console details.",
      "Added fallback artwork for games that do not have a usable image.",
    ],
  },
  {
    title: "Interface & Usability",
    updates: [
      "Improved responsive layouts for the form, result cards, and full-card details on phone, tablet, and desktop screens.",
      "Updated result titles to wrap cleanly and stay centered; centered the searched-item subtitle and made its card more compact.",
      "Made album cover art square in full-card details and added a scrolling back control on smaller screens.",
      "Improved home-page genre descriptions, including broader Alternative and dedicated Metal descriptions.",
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
        <p className="patchNotesIntro">[Last Updated: December 3, 2026]</p>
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
