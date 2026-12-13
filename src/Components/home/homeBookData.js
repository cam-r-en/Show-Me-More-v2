// Pre-resolved Open Library identities for the curated book home shelves, so the
// home page can show portraits and covers without waiting on the paced search
// queue. Names missing here (or manga, which uses AniList) fall back to live lookups.
// To add an entry: author -> Open Library author key (OL...A) with a portrait;
// series -> cover_i of a representative book from an Open Library search.
// Genre artwork lives in public/imgs; paths are relative to the public folder.
export const BOOK_CUSTOM_IMAGES = {
  "book-standard": {
    Fantasy: "imgs/Books/Standard Books/Genres - Fantasy [SB].png",
    "Science Fiction":
      "imgs/Books/Standard Books/Genres - Science Fiction [SB].png",
    Mystery: "imgs/Books/Standard Books/Genres - Mystery [SB].png",
    Romance: "imgs/Books/Standard Books/Genres - Romance [SB].png",
    Horror: "imgs/Books/Standard Books/Genres - Horror [SB].png",
    "Historical Fiction":
      "imgs/Books/Standard Books/Genres - Historical Fiction [SB].png",
    Biography: "imgs/Books/Standard Books/Genres - Biography [SB].png",
    Thriller: "imgs/Books/Standard Books/Genres - Thriller [SB].png",
    Adventure: "imgs/Books/Standard Books/Genres - Adventure [SB].png",
    "Literary Fiction":
      "imgs/Books/Standard Books/Genres - Literary Fiction [SB].png",
  },
  "book-comics": {
    Superheroes: "imgs/Books/Comics & Graphic Novels/Genres - SH [C&GN].png",
    Fantasy: "imgs/Books/Comics & Graphic Novels/Genres - Fantasy [C&GN].png",
    "Science Fiction":
      "imgs/Books/Comics & Graphic Novels/Genres - Science Fiction [C&GN].png",
    Horror: "imgs/Books/Comics & Graphic Novels/Genres - Horror [C&GN].png",
    Adventure:
      "imgs/Books/Comics & Graphic Novels/Genres - Adventure [C&GN].png",
    Mystery: "imgs/Books/Comics & Graphic Novels/Genres - Mystery [C&GN].png",
    Humor: "imgs/Books/Comics & Graphic Novels/Genres - Humor [C&GN].png",
    Memoir: "imgs/Books/Comics & Graphic Novels/Genres - Memoir [C&GN].png",
    Crime: "imgs/Books/Comics & Graphic Novels/Genres - Crime [C&GN].png",
    "Historical Fiction":
      "imgs/Books/Comics & Graphic Novels/Genres - Historical History [C&GN].png",
  },
  "book-manga": {
    Action: "imgs/Books/Manga/Genres - Action [M].png",
    Adventure: "imgs/Books/Manga/Genres - Adventure [M].png",
    Fantasy: "imgs/Books/Manga/Genres - Fantasy [M].png",
    Romance: "imgs/Books/Manga/Genres - Romance [M].png",
    Horror: "imgs/Books/Manga/Genres - Horror [M].png",
    "Science fiction": "imgs/Books/Manga/Genres - Science Fiction [M].png",
    Sports: "imgs/Books/Manga/Genres - Sports [M].png",
    Mystery: "imgs/Books/Manga/Genres - Mystery [M].png",
    Comedy: "imgs/Books/Manga/Genres - Comedy [M].png",
    "Historical fiction":
      "imgs/Books/Manga/Genres - Historical Fiction [M].png",
  },
};

export const HOME_BOOK_AUTHORS = {
  standard: {
    "Agatha Christie": { key: "OL27695A", birthDate: "15 September 1890", workCount: 1476 },
    "Stephen King": { key: "OL19981A", birthDate: "21 September 1947", workCount: 669 },
    "Toni Morrison": { key: "OL31120A", birthDate: "18 February 1931", workCount: 95 },
    "J. R. R. Tolkien": { key: "OL26320A", birthDate: "3 January 1892", workCount: 346 },
    "Octavia Butler": { key: "OL30802A", birthDate: "June 22, 1947", workCount: 36 },
    "Jane Austen": { key: "OL21594A", birthDate: "December 16, 1775", workCount: 2239 },
    "Brandon Sanderson": { key: "OL1394865A", birthDate: "19 December 1975", workCount: 238 },
    "Ursula K. Le Guin": { key: "OL31353A", birthDate: "21 October 1929", workCount: 253 },
    "George Orwell": { key: "OL118077A", birthDate: "25 June 1903", workCount: 684 },
    "Maya Angelou": { key: "OL28885A", birthDate: "April 4, 1928", workCount: 228 },
  },
  comics: {
    "Alan Moore": { key: "OL440715A", birthDate: "18 November 1953", workCount: 284 },
    "Neil Gaiman": { key: "OL53305A", birthDate: "10 November 1960", workCount: 510 },
    "Stan Lee": { key: "OL560209A", birthDate: "1922", workCount: 863 },
    "Marjane Satrapi": { key: "OL1394320A", birthDate: "22 November 1969", workCount: 21 },
    "Art Spiegelman": { key: "OL250856A", birthDate: "15 Feb 1948", workCount: 57 },
    "Frank Miller": { key: "OL2598986A", birthDate: "27 January 1957", workCount: 397 },
    "Jack Kirby": { key: "OL62662A", birthDate: "28 August 1917", workCount: 120 },
    "Scott Snyder": { key: "OL2677807A", birthDate: "15 January 1976", workCount: 197 },
  },
};

export const HOME_BOOK_SERIES_COVERS = {
  standard: {
    "Harry Potter": 15155833,
    "The Lord of the Rings": 14625765,
    Dune: 11481354,
    "The Hunger Games": 12878880,
    "Percy Jackson": 7396660,
    "Sherlock Holmes": 6717853,
    "The Chronicles of Narnia": 9321656,
    "The Wheel of Time": 182462,
    "A Song of Ice and Fire": 8231751,
    "The Witcher": 7360819,
  },
  comics: {
    Batman: 2737891,
    "Spider-Man": 535745,
    Superman: 4796862,
    "X-Men": 535987,
    "The Sandman": 797919,
    Saga: 12679639,
    "Wonder Woman": 12667422,
    "The Avengers": 535502,
    Hellboy: 8129289,
    "Teenage Mutant Ninja Turtles": 12904978,
  },
};
