import { BOOK_TYPES } from "./books/bookOptions.js";

// `suggestionType` opts a text field into provider-backed autocomplete in Form.jsx.
const FORM_OPTIONS = [
  {
    value: "Books",
    label: "Books",
    subcategoryQuestion: "Which type of books are you looking for?",
    subOptions: Object.entries(BOOK_TYPES).map(([value, bookType]) => ({
      value,
      label: bookType.label,
      fields: [
        {
          id: "bookSearchType",
          label: "What would you like to search by?",
          type: "radio",
          options: [
            { value: "genres", label: "Genres" },
            { value: "authors", label: "Authors" },
            { value: "similar", label: "Similar Titles" },
          ],
          subfields: {
            genres: [
              { id: "bookGenres", label: "Which genres do you enjoy?", type: "checkbox", options: bookType.genres },
            ],
            authors: [
              { id: "bookAuthors", label: "Which authors do you enjoy?", type: "checkbox", options: bookType.authors },
              { id: "book-text", label: "Or add authors by name", type: "text", placeholder: "Type an author name", addLabel: "Add author", suggestionType: `book-author-${value}` },
            ],
            similar: [
              { id: "bookSeries", label: "Find books similar to a series or character", type: "checkbox", options: bookType.series },
              {
                id: "book-text",
                label: "Or add favorite titles for similar books",
                type: "text",
                placeholder: "Type a title or title and author",
                addLabel: "Add title",
                suggestionType: `book-title-${value}`,
                note: value === "manga"
                  ? "Recommendations and related manga are provided by AniList."
                  : "Recommendations use shared Open Library subjects; catalog tags can be incomplete.",
              },
            ],
          },
        },
      ],
    })),
  },
  {
    // Music discovery options
    value: "Music",
    label: "Music",
    subOptions: [
      {
        // Music by genre
        value: "genre",
        label: "Genre",
        fields: [
          {
            id: "genreTitles",
            label: "What genres are you looking for?",
            type: "checkbox",
            options: [
              "Hip Hop",
              "Rock",
              "Pop",
              "Jazz",
              "Metal",
              "Country",
              "R&B",
              "Blues",
            ],
          },
        ],
      },
      {
        // Similar or new albums
        value: "albums",
        label: "Albums",
        fields: [
          {
            id: "eitherOr",
            label: "Are you looking for a similar album or something new?",
            type: "radio",
            options: ["Similar Albums", "Something New"],
            subfields: {
              "Similar Albums": [
                {
                  id: "length",
                  label: "How long should the album be?",
                  type: "checkbox",
                  options: ["5-10 Songs", "12-20 Songs", "Doesn't Matter"],
                },
                {
                  id: "similarTo",
                  label: "What're we looking for?",
                  type: "text",
                  suggestionType: "album",
                },
              ],
              "Something New": [
                {
                  id: "genreTitles",
                  label: "What genres are you looking for?",
                  type: "checkbox",
                  options: [
                    "Hip-Hop",
                    "Rock",
                    "Pop",
                    "Jazz",
                    "Metal",
                    "Country",
                    "R&B",
                    "Blues",
                  ],
                },
                {
                  id: "length",
                  label: "How long should the album be?",
                  type: "checkbox",
                  options: ["5-10 Songs", "12-20 Songs", "Doesn't Matter"],
                },
              ],
            },
          },
        ],
      },
      {
        // Similar or new artists
        value: "artists",
        label: "Artists",
        fields: [
          {
            id: "eitherOr",
            label: "Are you looking for similar artists or something new?",
            type: "radio",
            options: ["Similar Artists", "Something New"],
            subfields: {
              "Similar Artists": [
                {
                  id: "similarTo",
                  label: "Who're we looking for?",
                  type: "text",
                  suggestionType: "artist",
                },
              ],
              "Something New": [
                {
                  id: "genreTitles",
                  label: "What genres are you looking for?",
                  type: "checkbox",
                  options: [
                    "Hip-Hop",
                    "Rock",
                    "Pop",
                    "Jazz",
                    "Metal",
                    "Country",
                    "R&B",
                    "Blues",
                  ],
                },
              ],
            },
          },
        ],
      },
    ],
  },
  {
    // Game discovery options
    value: "Games",
    label: "Games",
    subOptions: [
      {
        // Games by genre and filters
        value: "genre",
        label: "Genre",
        fields: [
          {
            id: "favoriteGenres",
            label: "What're some of your favorite genres?",
            type: "checkbox",
            options: [
              "Action",
              "Adventure",
              "Shooter",
              "Fighting",
              "Strategy",
              "Puzzle",
              "Simulation",
              "Platformer",
              "Racing",
              "Sports",
              "RPG",
            ],
          },
          {
            id: "preferrableConsole",
            label: "What console(s) do you play on?",
            type: "checkbox",
            options: [
              "Playstation",
              "Xbox",
              "Nintendo",
              "PC",
              "iOS",
              "Android",
              "Any",
            ],
          },
          {
            id: "preferrableDevelopers",
            label: "Any specific developers or publishers?",
            type: "checkbox",
            options: [
              "Activision",
              "Insomniac",
              "Valve",
              "Ubisoft",
              "Square Enix",
              "Capcom",
              "Sega",
              "EA",
              "Nintendo",
              "Telltale",
              "Naughty Dog",
              "Treyarch",
              "2K",
              "Rockstar",
              "Any",
            ],
          },
          {
            id: "ageRating",
            label: "What age range do you want to stay in?",
            type: "checkbox",
            options: [
              "E (Everyone)",
              "E10+ (Everyone 10+)",
              "T (Teen)",
              "M (Mature)",
              "Any",
            ],
          },
        ],
      },
      {
        // Similar or new game titles
        value: "titles",
        label: "Titles",
        fields: [
          {
            id: "eitherOr",
            label: "Are you looking for a similar title or something new?",
            type: "radio",
            options: ["Similar Title", "Something New"],
            subfields: {
              "Similar Title": [
                {
                  id: "similarTo",
                  label: "What're we looking for?",
                  type: "text",
                  suggestionType: "game",
                },
              ],
              "Something New": [
                {
                  id: "favoriteGenres",
                  label: "What's some of your favorite genres?",
                  type: "checkbox",
                  options: [
                    "Action",
                    "Adventure",
                    "Shooter",
                    "Fighting",
                    "Strategy",
                    "Puzzle",
                    "Simulation",
                    "Platformer",
                    "Racing",
                    "Sports",
                    "RPG",
                    "Any",
                  ],
                },
                {
                  id: "preferrableConsole",
                  label: "What console(s) do you play on?",
                  type: "checkbox",
                  options: [
                    "Playstation",
                    "Xbox",
                    "Nintendo",
                    "PC",
                    "iOS",
                    "Android",
                    "Any",
                  ],
                },
                {
                  id: "preferrableDevelopers",
                  label: "Any specific developers or publishers?",
                  type: "checkbox",
                  options: [
                    "Activision",
                    "Insomniac",
                    "Valve",
                    "Ubisoft",
                    "Square Enix",
                    "Capcom",
                    "Sega",
                    "EA",
                    "Nintendo",
                    "Telltale",
                    "Naughty Dog",
                    "Treyarch",
                    "2K",
                    "Rockstar",
                    "Any",
                  ],
                },
                {
                  id: "ageRating",
                  label: "What age range do you want to stay in?",
                  type: "checkbox",
                  options: [
                    "E (Everyone)",
                    "E10+ (Everyone 10+)",
                    "T (Teen)",
                    "M (Mature)",
                    "Any",
                  ],
                },
              ],
            },
          },
        ],
      },
      {
        // Games by console family
        value: "consoles",
        label: "Consoles",
        fields: [
          {
            id: "consoleTitles",
            label: "What console(s) do you play on?",
            type: "checkbox",
            options: [
              "Playstation",
              "Xbox",
              "Nintendo",
              "PC",
              "Mobile",
            ],
          },
          {
            id: "ageRating",
            label: "What age range do you want to stay in?",
            type: "checkbox",
            options: [
              "E (Everyone)",
              "E10+ (Everyone 10+)",
              "T (Teen)",
              "M (Mature)",
              "Any",
            ],
          },
        ],
      },
    ],
  },
];

export default FORM_OPTIONS;
