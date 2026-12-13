// Static music content for the home page. Edit these lists to change which
// genres, artists, and albums appear on the music shelves.
export const FEATURED_CHART_SIZE = 25;
export const RECENT_RELEASE_DAYS = 90;

export const HOME_MUSIC_GENRES = [
  "pop",
  "hip-hop",
  "rock",
  "r&b",
  "alternative",
  "country",
  "metal",
  "indie",
  "jazz",
  "blues",
];

export const HOME_MUSIC_ARTISTS = [
  "Kendrick Lamar",
  "Drake",
  "Eminem",
  "Kanye West",
  "The Weeknd",
  "Beyoncé",
  "Frank Ocean",
  "Tyler, The Creator",
  "Billie Eilish",
  "Michael Jackson",
];

export const HOME_MUSIC_ALBUMS = [
  { artist: "Kendrick Lamar", album: "To Pimp a Butterfly" },
  { artist: "Kanye West", album: "My Beautiful Dark Twisted Fantasy" },
  { artist: "Radiohead", album: "OK Computer" },
  { artist: "Frank Ocean", album: "Blonde" },
  { artist: "Tyler, The Creator", album: "IGOR" },
  { artist: "The Weeknd", album: "After Hours" },
  { artist: "Marvin Gaye", album: "What's Going On" },
  { artist: "Travis Scott", album: "ASTROWORLD" },
  { artist: "Eminem", album: "The Marshall Mathers LP" },
  { artist: "Michael Jackson", album: "Thriller" },
];

// Genre artwork lives in public/imgs; paths are relative to the public folder.
export const MUSIC_CUSTOM_IMAGES = {
  Pop: "imgs/Music/Genres - Pop.png",
  Rock: "imgs/Music/Genres - Rock.png",
  "Hip-Hop": "imgs/Music/Genres - Hip-Hop.png",
  "R&B": "imgs/Music/Genres - R&B.png",
  Alternative: "imgs/Music/Genres - Alternative.png",
  Country: "imgs/Music/Genres - Country.png",
  Metal: "imgs/Music/Genres - Metal.png",
  Indie: "imgs/Music/Genres - Indie.png",
  Jazz: "imgs/Music/Genres - Jazz.png",
  Blues: "imgs/Music/Genres - Blues.png",
};

// Artist photos used in any category (also checked by name for result cards).
export const MUSIC_GLOBAL_IMAGES = {
  "Kanye West":
    "https://i.guim.co.uk/img/static/sys-images/Guardian/Pix/pictures/2015/6/19/1434708090471/1c912231-6c94-4b10-afa3-8828f5a3ed7f-620x372.jpeg?width=465&dpr=1&s=none&crop=none",
  "MIKE DEAN":
    "https://www.rollingstone.com/wp-content/uploads/2025/10/Mike-Dean-LEAD.jpg",
};

export const ARTIST_ALIASES = {
  traviscott: "Travis Scott",
  jacqueswebsterii: "Travis Scott",
  jacquesbermonwebsterii: "Travis Scott",
  aubreygraham: "Drake",
  aubreydrakegraham: "Drake",
  jayz: "JAŸ-Z",
  youngjeezy: "Jeezy",
  beyonce: "Beyoncé",
  beyonceknowles: "Beyoncé"
};
