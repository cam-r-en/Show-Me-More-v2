import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  customImages,
  fetchFeaturedMusicContent,
  fetchFeaturedGameContent,
  fetchHomeMusicContent,
  fetchHomeGameContent,
  getCustomImage,
} from "../Components/homeAPI.js";
import FullCard from "../Components/fullCard/fullCard.jsx";
import {
  formatDisplayDate,
  getFallbackItemImage,
  getHighResolutionArtworkUrl,
} from "../Components/fullCard/utility.js";
import ApiError from "../Components/ApiError.jsx";
import { BOOK_TYPES } from "../Components/books/bookOptions.js";
import {
  fetchBookHomeImages,
  fetchFeaturedBooks,
} from "../Components/itemResults/books/bookResults.js";
import "./Home.css";

const BOOK_SHELVES = [
  ["genres", "Genres"],
  ["authors", "Authors"],
  ["series", "Popular series & characters"],
];

const FEATURED_BOOK_ROWS = {
  standard: {
    title: "Hidden Gems",
    description:
      "Fiction rated at least 4 out of 5 with 10–100 ratings on Open Library; catalog ratings are not a measure of overall popularity.",
  },
  comics: {
    title: "Superhero Highlights",
    description:
      "Superhero comics ranked by Open Library reading-log activity; catalog subject tags may be incomplete.",
  },
  manga: {
    title: "Completed Series",
    description:
      "Popular manga marked finished by AniList, excluding titles with an unfinished direct manga sequel.",
  },
};

function navigateToBookResults(navigate, item) {
  const isAuthor = item.type === "book-author";
  const isBook = item.type === "book" && !item.shelf;
  navigate("/results", {
    state: {
      category: "Books",
      bookType: item.bookType,
      genres: item.shelf === "genres" ? [item.name] : [],
      authors: isAuthor ? [item.authorKey ? item : item.name] : [],
      series: item.shelf === "series" ? [item.name] : [],
      query: isBook ? [item] : [],
    },
  });
}

function FeaturedBooksBlock() {
  const [activeType, setActiveType] = useState("standard");
  const [entries, setEntries] = useState({});
  const [errors, setErrors] = useState({});
  const [retryCount, setRetryCount] = useState(0);
  const [selectedItem, setSelectedItem] = useState(null);
  const navigate = useNavigate();
  const types = Object.keys(FEATURED_BOOK_ROWS);
  const index = types.indexOf(activeType);
  const items = entries[activeType];
  const error = errors[activeType];

  useEffect(() => {
    if (items || error) return undefined;
    const controller = new AbortController();
    fetchFeaturedBooks(activeType, { signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted)
          setEntries((previous) => ({ ...previous, [activeType]: result }));
      })
      .catch((fetchError) => {
        if (!controller.signal.aborted)
          setErrors((previous) => ({ ...previous, [activeType]: fetchError }));
      });
    return () => controller.abort();
  }, [activeType, items, error, retryCount]);

  return (
    <>
      <section
        className={`featuredSection featured-books featured-books--${activeType}`}
        aria-labelledby="featured-books-title"
      >
        <div className="featuredIntro">
          <p className="categoryEyebrow">ON THE RADAR / CURRENT PICKS</p>
          <h2 className="featuredTitle" id="featured-books-title">
            FEATURED BOOKS
          </h2>
          <p className="featuredDescription">
            Discover a different selection for each type of book.
          </p>
          <div className="booksSwitcher" aria-label="Featured book type">
            <button
              type="button"
              aria-label="Previous featured book type"
              onClick={() =>
                setActiveType(types[(index - 1 + types.length) % types.length])
              }
            >
              {"<"}
            </button>
            <h3 className="categoryTitle" aria-live="polite">
              {BOOK_TYPES[activeType].label.toUpperCase()}
            </h3>
            <button
              type="button"
              aria-label="Next featured book type"
              onClick={() => setActiveType(types[(index + 1) % types.length])}
            >
              {">"}
            </button>
          </div>
        </div>
        <div className="featuredContent">
          <div className="subcategoryTag featuredNav">
            <h3 className="subcategoryTitle">
              {FEATURED_BOOK_ROWS[activeType].title}
            </h3>
          </div>
          <p className="featuredRowDescription">
            {FEATURED_BOOK_ROWS[activeType].description}
          </p>
          {error ? (
            <ApiError
              error={error}
              category="Books"
              context={`Featured ${BOOK_TYPES[activeType].label}`}
              compact
              onRetry={() => {
                setErrors((previous) => {
                  const next = { ...previous };
                  delete next[activeType];
                  return next;
                });
                setRetryCount((count) => count + 1);
              }}
            />
          ) : !items ? (
            <p className="featuredLoading" role="status">
              Loading featured books...
            </p>
          ) : (
            <FeaturedRow
              title={FEATURED_BOOK_ROWS[activeType].title}
              items={items}
              onSelect={setSelectedItem}
            />
          )}
        </div>
      </section>
      <FullCard
        item={selectedItem}
        onClose={() => setSelectedItem(null)}
        onNavigate={(targetItem) => {
          const book = targetItem || selectedItem;
          if (book) navigateToBookResults(navigate, book);
        }}
      />
    </>
  );
}

// Book shelves load previews independently for each book type and subcategory.
function BooksCategoryBlock() {
  const [activeType, setActiveType] = useState("standard");
  const [activeShelf, setActiveShelf] = useState(0);
  const [direction, setDirection] = useState("right");
  const [imagesByShelf, setImagesByShelf] = useState({});
  const [imageErrors, setImageErrors] = useState({});
  const [failedImages, setFailedImages] = useState({});
  const [retryCount, setRetryCount] = useState(0);
  const [selectedItem, setSelectedItem] = useState(null);
  const navigate = useNavigate();
  const types = Object.keys(BOOK_TYPES);
  const currentIndex = types.indexOf(activeType);
  const data = BOOK_TYPES[activeType];
  const [field, label] = BOOK_SHELVES[activeShelf];
  const shelfKey = `${activeType}:${field}`;
  const images = imagesByShelf[shelfKey];
  const imageError = imageErrors[shelfKey];
  const hasCustomGenres =
    field === "genres" &&
    data.genres.every((genre) => getCustomImage(genre, `book-${activeType}`));
  const getShelfImage = (value) =>
    (field === "genres" && getCustomImage(value, `book-${activeType}`)) ||
    (field === "authors" ? images?.[value]?.imageUrl : images?.[value]);
  const hasImageFailure =
    imageError ||
    (images && data[field].some((value) => !getShelfImage(value))) ||
    failedImages[shelfKey]?.length > 0;
  const imageLabel =
    field === "authors"
      ? "author images"
      : field === "genres"
        ? "genre images"
        : "book covers";

  useEffect(() => {
    if (hasCustomGenres || images || imageError || selectedItem)
      return undefined;
    const controller = new AbortController();
    fetchBookHomeImages(activeType, field, BOOK_TYPES[activeType][field], {
      signal: controller.signal,
    })
      .then((result) => {
        if (!controller.signal.aborted) {
          setImagesByShelf((previous) => ({ ...previous, [shelfKey]: result }));
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          console.warn(
            `Could not load ${field} previews for ${activeType}:`,
            error,
          );
          if (error.partialImages) {
            setImagesByShelf((previous) => ({
              ...previous,
              [shelfKey]: error.partialImages,
            }));
          }
          setImageErrors((previous) => ({ ...previous, [shelfKey]: error }));
        }
      });
    return () => controller.abort();
  }, [
    activeType,
    field,
    shelfKey,
    images,
    imageError,
    retryCount,
    selectedItem,
    hasCustomGenres,
  ]);

  const changeShelf = (step) => {
    setDirection(step > 0 ? "right" : "left");
    setActiveShelf(
      (current) => (current + step + BOOK_SHELVES.length) % BOOK_SHELVES.length,
    );
  };
  const search = (item) => {
    navigateToBookResults(navigate, item);
  };
  const retryImages = () => {
    setImagesByShelf((previous) => {
      const next = { ...previous };
      delete next[shelfKey];
      return next;
    });
    setImageErrors((previous) => {
      const next = { ...previous };
      delete next[shelfKey];
      return next;
    });
    setFailedImages((previous) => {
      const next = { ...previous };
      delete next[shelfKey];
      return next;
    });
    setRetryCount((count) => count + 1);
  };

  return (
    <>
      <section
        className={`categorySection booksSection booksSection--${activeType}`}
      >
        <div className="categoryIntro">
          <p className="categoryEyebrow">03 / EXPLORE</p>
          <h2 className="categoryTitle">BOOKS</h2>
          <p className="categoryDescription">
            Explore stories, creators, and worlds with Open Library and AniList.
          </p>
          <div className="bookIntroDivider" aria-hidden="true" />
          <div className="booksSwitcher" aria-label="Book type">
            <button
              type="button"
              aria-label="Previous book type"
              onClick={() =>
                setActiveType(
                  types[(currentIndex - 1 + types.length) % types.length],
                )
              }
            >
              {"<"}
            </button>
            <h3 className="categoryTitle" aria-live="polite">
              {data.label.toUpperCase()}
            </h3>
            <button
              type="button"
              aria-label="Next book type"
              onClick={() =>
                setActiveType(types[(currentIndex + 1) % types.length])
              }
            >
              {">"}
            </button>
          </div>
        </div>
        <div className="subcategoriesWrapper">
          <div className="subcategoryTag">
            <button
              type="button"
              aria-label="Previous book subcategory"
              onClick={() => changeShelf(-1)}
            >
              {"<"}
            </button>
            <span className="subcategoryTitle" aria-live="polite">
              {label.toUpperCase()}
            </span>
            <button
              type="button"
              aria-label="Next book subcategory"
              onClick={() => changeShelf(1)}
            >
              {">"}
            </button>
          </div>
          {hasImageFailure && (
            <div className="bookImageStatus" role="status">
              <p>
                Some {imageLabel} are unavailable or couldn&apos;t be loaded.
              </p>
              <button
                className="api-error-retry"
                type="button"
                onClick={retryImages}
              >
                Try again
              </button>
            </div>
          )}
          {!hasCustomGenres && !images && !imageError && (
            <p className="bookImageStatus" role="status">
              Loading {field === "authors" ? "author photos" : "book covers"}...
            </p>
          )}
          <div
            className={`subcategorySection slide-${direction}`}
            key={shelfKey}
          >
            <div className="displayList">
              {data[field].map((value) => {
                const imageUrl = getShelfImage(value);
                return (
                  <div className="bookHomeEntry" key={value}>
                    <button
                      className={`card bookHomeCard${field === "authors" ? " bookHomeCard--author" : ""}`}
                      type="button"
                      onClick={() =>
                        setSelectedItem(
                          field === "authors" && images?.[value]
                            ? images[value]
                            : {
                                type:
                                  field === "authors" ? "book-author" : "book",
                                name: value,
                                bookType: activeType,
                                shelf: field,
                                imageUrl: field === "authors" ? "" : imageUrl,
                                summary:
                                  field === "authors"
                                    ? ""
                                    : `Explore ${value} in ${data.label}.`,
                                externalUrl:
                                  field === "authors" || activeType === "manga"
                                    ? ""
                                    : `https://openlibrary.org/search?${new URLSearchParams(
                                        {
                                          [field === "genres"
                                            ? "subject"
                                            : "title"]: value,
                                        },
                                      )}`,
                              },
                        )
                      }
                    >
                      <img
                        key={retryCount}
                        src={
                          imageUrl ||
                          getFallbackItemImage({
                            type: field === "authors" ? "book-author" : "book",
                          })
                        }
                        alt=""
                        className="cardImage"
                        loading="lazy"
                        decoding="async"
                        onError={(event) => {
                          if (
                            imageUrl &&
                            event.currentTarget.src ===
                              new URL(imageUrl, document.baseURI).href
                          ) {
                            setFailedImages((previous) => ({
                              ...previous,
                              [shelfKey]: [
                                ...new Set([
                                  ...(previous[shelfKey] || []),
                                  value,
                                ]),
                              ],
                            }));
                          }
                          event.currentTarget.onerror = null;
                          event.currentTarget.src = getFallbackItemImage({
                            type: field === "authors" ? "book-author" : "book",
                          });
                        }}
                      />
                      <span className="cardName">{value}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>
      <FullCard
        item={selectedItem}
        onClose={() => setSelectedItem(null)}
        onNavigate={search}
      />
    </>
  );
}

/**
 * Local Image Helper:
 * Resolves the best available image URL from various object schemas (Spotify, IGDB, custom maps, etc.) with a fallback.
 */
const getItemImage = (item, customImages = {}) => {
  if (!item) return "default-image.jpg";
  const imageUrl =
    customImages[item.name] ||
    item.imageUrl ||
    item.icons?.[0]?.url ||
    item.images?.[0]?.url ||
    item.background_image ||
    item.image_background ||
    item.image ||
    getFallbackItemImage(item);
  return getHighResolutionArtworkUrl(imageUrl);
};

// Translate a clicked home card into the same search state used by the form.
const getHomeSearchState = (item, mainCategory, subcategory) => {
  const name = item?.name || item?.title;
  if (!name) return null;

  if (mainCategory === "music") {
    if (item.type === "genre") {
      return {
        category: "Music",
        subcategory: "genre",
        subfield: "",
        query: [],
        none: [name],
        lengths: [],
      };
    }

    if (item.type === "artist") {
      return {
        category: "Music",
        subcategory: "artists",
        subfield: "Similar Artists",
        query: [item],
        none: [],
        lengths: [],
      };
    }

    if (item.type === "album") {
      return {
        category: "Music",
        subcategory: "albums",
        subfield: "Similar Albums",
        query: [item],
        none: [],
        lengths: ["Doesn't Matter"],
      };
    }

    if (item.type === "song") {
      return {
        category: "Music",
        subcategory: "songs",
        subfield: "Similar Songs",
        query: [item],
        none: [],
        lengths: [],
      };
    }
  }

  if (mainCategory === "games") {
    if (subcategory === "popular") {
      // Preserve the selected catalog identity when looking for similar games.
      return {
        category: "Games",
        subcategory: "titles",
        subfield: "Similar Title",
        query: [item],
        genres: [],
        platforms: [],
      };
    }

    if (subcategory === "consoles") {
      // Console cards launch the dedicated exclusive-games search for that family.
      return {
        category: "Games",
        subcategory: "consoles",
        subfield: "",
        query: [],
        genres: [],
        platforms: [name],
      };
    }

    const searchState = {
      category: "Games",
      subcategory: "genre",
      subfield: "",
      query: [],
      genres: [],
      platforms: [],
    };

    if (subcategory === "genres") {
      searchState.genres = [item.slug || name];
    } else {
      searchState.genres = (item.genres || [])
        .map((genre) => genre.slug)
        .filter(Boolean);

      if (
        searchState.genres.length === 0 &&
        searchState.platforms.length === 0
      ) {
        searchState.query = [name];
      }
    }

    return searchState;
  }

  return null;
};

// Link home cards to their provider page when a direct URL is not already available.
const getHomeItemUrl = (item, mainCategory, subcategory) => {
  if (!item) return null;
  if (item.externalUrl || item.url) return item.externalUrl || item.url;
  if (mainCategory !== "games" || !item.slug) return null;

  return subcategory === "popular"
    ? `https://www.igdb.com/games/${encodeURIComponent(item.slug)}`
    : null;
};

function FeaturedCard({ item, onSelect }) {
  const image = (
    <img
      src={getItemImage(item, customImages)}
      alt=""
      loading="lazy"
      decoding="async"
      onError={(event) => {
        event.currentTarget.onerror = null;
        event.currentTarget.src = getFallbackItemImage(item);
      }}
    />
  );
  const kind =
    item.type === "book"
      ? "Book"
      : item.type === "artist"
        ? "Artist"
        : item.type === "song"
          ? "Song"
          : item.type === "game"
            ? "Game"
            : "Album / EP";
  const detail =
    item.artist ||
    item.primaryGenreName ||
    (item.type === "game" && item.released
      ? formatDisplayDate(item.released)
      : "");
  const content = (
    <>
      {image}
      <span className="featuredCardKind">{kind}</span>
      <span className="featuredCardName">{item.name}</span>
      {detail && <span className="featuredCardDetail">{detail}</span>}
    </>
  );

  return (
    <button
      className={`featuredCard${item.type === "book" ? " featuredCard--book" : ""}${item.type === "game" ? " featuredCard--game" : ""}`}
      type="button"
      onClick={() => onSelect(item)}
      aria-label={`Show details for ${item.name}`}
    >
      {content}
    </button>
  );
}

// Featured cards scroll horizontally within the selected category.
function FeaturedRow({ title, items, onSelect }) {
  const gridRef = useRef(null);
  const [canScrollPrevious, setCanScrollPrevious] = useState(false);
  const [canScrollNext, setCanScrollNext] = useState(false);

  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;

    const updateScrollButtons = () => {
      setCanScrollPrevious(grid.scrollLeft > 3);
      setCanScrollNext(
        grid.scrollLeft + grid.clientWidth < grid.scrollWidth - 1,
      );
    };
    updateScrollButtons();
    const observer = new ResizeObserver(updateScrollButtons);
    observer.observe(grid);
    return () => observer.disconnect();
  }, [items]);

  const updateScrollButtons = (event) => {
    const grid = event.currentTarget;
    setCanScrollPrevious(grid.scrollLeft > 3);
    setCanScrollNext(grid.scrollLeft + grid.clientWidth < grid.scrollWidth - 1);
  };

  const scrollCards = (direction) => {
    const grid = gridRef.current;
    if (grid) grid.scrollBy({ left: direction * grid.clientWidth * 0.8 });
  };

  return (
    <div className="featuredRow">
      {items.length > 0 ? (
        <div className="featuredCardCarousel">
          <button
            className="featuredScrollButton"
            type="button"
            aria-label={`Scroll ${title} left`}
            disabled={!canScrollPrevious}
            onClick={() => scrollCards(-1)}
          >
            {"<"}
          </button>
          <div
            className="featuredGrid"
            ref={gridRef}
            onScroll={updateScrollButtons}
          >
            {items.map((item, index) => (
              <FeaturedCard
                key={`${item.id || item.name}-${index}`}
                item={item}
                onSelect={onSelect}
              />
            ))}
          </div>
          <button
            className="featuredScrollButton"
            type="button"
            aria-label={`Scroll ${title} right`}
            disabled={!canScrollNext}
            onClick={() => scrollCards(1)}
          >
            {">"}
          </button>
        </div>
      ) : (
        <p className="featuredEmpty">
          No matching items are available right now.
        </p>
      )}
    </div>
  );
}

function FeaturedCategoryBlock({
  mainCategory,
  content,
  error,
  isLoading,
  onRetry,
}) {
  const [selectedItem, setSelectedItem] = useState(null);
  const [activeRowIndex, setActiveRowIndex] = useState(0);
  const [direction, setDirection] = useState("right");
  const navigate = useNavigate();
  const isMusic = mainCategory === "music";
  const rows = isMusic
    ? [
        {
          title: "Most-charted Artists",
          description:
            "Artists appearing most often across current iTunes Store charts.",
          items: content?.artists || [],
        },
        {
          title: "Top Songs",
          description: "Current US iTunes Store song chart.",
          items: content?.songs || [],
        },
        {
          title: "Top Albums & EPs",
          description: "Current US iTunes Store album chart.",
          items: content?.albums || [],
        },
        {
          title: "Recent Chart Releases",
          description:
            "Songs and albums released in the last 90 days that are currently charting.",
          items: content?.recentReleases || [],
        },
      ]
    : [
        ...(content?.popularByConsole || []).map(({ platform, items }) => ({
          title: `Popular ${platform} Exclusives of the 2020s`,
          description: `Popular games released from 2020 through ${
            content?.year || new Date().getUTCFullYear()
          } for ${platform}, also available on PC.`,
          items,
        })),
        {
          title: "Most Popular PC Games",
          description:
            "PC games with the most IGDB ratings; titles may also appear on consoles.",
          items: content?.popularSteam || [],
        },
      ];
  const activeRow = rows[activeRowIndex] || rows[0];

  const changeActiveRow = (step, nextDirection) => {
    setDirection(nextDirection);
    setActiveRowIndex(
      (currentIndex) => (currentIndex + step + rows.length) % rows.length,
    );
  };

  return (
    <>
      <section
        className={`featuredSection featured-${mainCategory}`}
        aria-labelledby={`featured-${mainCategory}-title`}
      >
        <div className="featuredIntro">
          <p className="categoryEyebrow">ON THE RADAR / CURRENT PICKS</p>
          <h2 className="featuredTitle" id={`featured-${mainCategory}-title`}>
            FEATURED {mainCategory.toUpperCase()}
          </h2>
          <p className="featuredDescription">
            {isMusic
              ? "Current US iTunes Store charts, with artists ranked by chart appearances."
              : "IGDB rating counts for 2020s console exclusives and PC games from all years."}
          </p>
        </div>

        <div className="featuredContent">
          {isLoading ? (
            <p className="featuredLoading" role="status">
              Loading featured {mainCategory}...
            </p>
          ) : error ? (
            <ApiError
              error={error}
              category={mainCategory}
              context={`Featured ${mainCategory}`}
              onRetry={onRetry}
              compact
            />
          ) : (
            <div className="featuredCarousel">
              <div className="subcategoryTag featuredNav">
                <button
                  type="button"
                  aria-label={`Previous featured ${mainCategory} category`}
                  onClick={() => changeActiveRow(-1, "left")}
                >
                  {"<"}
                </button>
                <div className="featuredNavHeading" aria-live="polite">
                  <h3 className="subcategoryTitle">{activeRow.title}</h3>
                  <span className="featuredPosition">
                    {activeRowIndex + 1} / {rows.length}
                  </span>
                </div>
                <button
                  type="button"
                  aria-label={`Next featured ${mainCategory} category`}
                  onClick={() => changeActiveRow(1, "right")}
                >
                  {">"}
                </button>
              </div>
              <p className="featuredRowDescription">{activeRow.description}</p>
              <div
                className={`featuredActiveRow slide-${direction}`}
                key={activeRow.title}
              >
                <FeaturedRow {...activeRow} onSelect={setSelectedItem} />
              </div>
            </div>
          )}
        </div>
      </section>

      <FullCard
        item={selectedItem}
        customImages={customImages}
        externalUrl={getHomeItemUrl(
          selectedItem,
          mainCategory,
          isMusic
            ? selectedItem?.type === "artist"
              ? "artists"
              : "albums"
            : "popular",
        )}
        onClose={() => setSelectedItem(null)}
        onNavigate={(targetItem) => {
          const itemToNavigate = targetItem || selectedItem;
          const subcategory = isMusic
            ? itemToNavigate?.type === "artist"
              ? "artists"
              : "albums"
            : "popular";
          const searchState = getHomeSearchState(
            itemToNavigate,
            mainCategory,
            subcategory,
          );
          if (searchState) navigate("/results", { state: searchState });
        }}
      />
    </>
  );
}

/**
 * Manages a horizontal category section (e.g., Music, Games) with
 * interactive subcategory tabs, sliding animations, item grids, and modal popups.
 */
function CategoryBlock({
  mainCategory,
  subcategories,
  customImages,
  isLoading,
  errors,
  onRetry,
}) {
  const subCategoryNames = Object.keys(subcategories);

  // State for the currently active tab, slide animation direction, and selected card modal
  const [activeTab, setActiveTab] = useState(subCategoryNames[0]);
  const [direction, setDirection] = useState("right");
  const [selectedItem, setSelectedItem] = useState(null);

  const navigate = useNavigate();
  const currentItems = subcategories[activeTab] || [];
  const currentIndex = subCategoryNames.indexOf(activeTab);
  const categoryDescription =
    mainCategory.toLowerCase() === "music"
      ? "Find artists, albums, and genres worth getting lost in. (Sourced from Apple Music)"
      : "Explore game worlds, genres, and console exclusives. (Sourced from IGDB)";

  // Handler to cycle to the next subcategory tab with a right slide direction
  const handleNext = () => {
    setDirection("right");
    setActiveTab(
      subCategoryNames[(currentIndex + 1) % subCategoryNames.length],
    );
  };
  // Handler to cycle to the previous subcategory tab with a left slide direction
  const handlePrevious = () => {
    setDirection("left");
    setActiveTab(
      subCategoryNames[
        (currentIndex - 1 + subCategoryNames.length) % subCategoryNames.length
      ],
    );
  };

  return (
    <>
      <section
        className={`categorySection category-${mainCategory.toLowerCase()}`}
      >
        <div className="categoryIntro">
          <p className="categoryEyebrow">
            {mainCategory.toLowerCase() === "music" ? "01" : "02"} / EXPLORE
          </p>
          <h2 className="categoryTitle">{mainCategory.toUpperCase()}</h2>
          <p className="categoryDescription">{categoryDescription}</p>
        </div>

        <div className="subcategoriesWrapper">
          {/* Tab Navigation Bar */}
          <div className="subcategoryTag">
            {currentIndex > 0 && (
              <button
                type="button"
                aria-label={`Previous ${mainCategory} category`}
                onClick={handlePrevious}
              >
                {"<"}
              </button>
            )}
            <span className="subcategoryTitle">{activeTab.toUpperCase()}</span>
            <button
              className="next-tab-btn"
              type="button"
              aria-label={`Next ${mainCategory} category`}
              onClick={handleNext}
            >
              {">"}
            </button>
          </div>

          {/* Subcategory Content Grid with Slide Animation */}
          <div
            className={`subcategorySection slide-${direction}`}
            key={activeTab}
          >
            <div className="displayList">
              {isLoading ? (
                <p role="status">
                  Loading {mainCategory} {activeTab}...
                </p>
              ) : (
                <>
                  {currentItems.length > 0
                    ? currentItems.map((item, i) => (
                        <div
                          key={`${item.id || item.name}-${i}`}
                          className="card"
                          onClick={() => setSelectedItem(item)} // Opens the FullCard modal on click
                          role="button"
                          tabIndex={0}
                        >
                          <img
                            src={getItemImage(item, customImages)}
                            alt={item.name}
                            className={`cardImage${item.type === "artist" ? " artistImage" : ""}${item.type === "game" ? " gameImage" : ""}`}
                            loading="lazy"
                            decoding="async"
                            onError={(event) => {
                              event.currentTarget.onerror = null;
                              event.currentTarget.src =
                                getFallbackItemImage(item);
                            }}
                          />
                          <p className="cardName">{item.name}</p>
                        </div>
                      ))
                    : !errors?.[activeTab] && (
                        <p>No {activeTab} are available right now.</p>
                      )}
                  {errors?.[activeTab] && (
                    <div className="homeContentError">
                      {currentItems.length > 0 && (
                        <p>Some items couldn&apos;t be loaded.</p>
                      )}
                      <ApiError
                        error={errors[activeTab]}
                        category={mainCategory}
                        context={`Home ${mainCategory} ${activeTab}`}
                        onRetry={onRetry}
                        compact
                      />
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Full Card Modal for inspecting clicked items */}
      <FullCard
        item={selectedItem}
        customImages={customImages}
        externalUrl={getHomeItemUrl(selectedItem, mainCategory, activeTab)}
        onClose={() => setSelectedItem(null)}
        onNavigate={(targetItem) => {
          const searchState = getHomeSearchState(
            targetItem || selectedItem,
            mainCategory,
            activeTab,
          );
          if (searchState) navigate("/results", { state: searchState });
        }}
      />
    </>
  );
}

/**
 * Renders the landing page, background video intro,
 * navigation buttons, and dynamically maps out category blocks.
 */
export default function Home() {
  const backgroundVideoRef = useRef(null);
  const introVideoRef = useRef(null);
  const [isCompactViewport, setIsCompactViewport] = useState(
    () => window.matchMedia("(max-width: 800px)").matches,
  );

  // State storing multi-domain content categories (music, games, etc.)
  const [category, setCategory] = useState({
    music: { genres: [], albums: [], artists: [] },
    games: { genres: [], popular: [], consoles: [] },
  });
  const [featuredContent, setFeaturedContent] = useState({
    music: null,
    games: null,
  });
  const [featuredErrors, setFeaturedErrors] = useState({
    music: null,
    games: null,
  });
  const [isFeaturedLoading, setIsFeaturedLoading] = useState({
    music: true,
    games: true,
  });
  const [featuredRetryCount, setFeaturedRetryCount] = useState({
    music: 0,
    games: 0,
  });
  const [homeLoading, setHomeLoading] = useState({ music: true, games: true });
  const [homeErrors, setHomeErrors] = useState({ music: {}, games: {} });
  const [homeRetryCount, setHomeRetryCount] = useState({ music: 0, games: 0 });

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    fetchHomeMusicContent(controller.signal)
      .then((data) => {
        if (active) {
          setCategory((prev) => ({ ...prev, music: data }));
          setHomeErrors((prev) => ({ ...prev, music: {} }));
        }
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error("Could not load home music:", error);
        if (active)
          setHomeErrors((prev) => ({
            ...prev,
            music: { genres: error, artists: error, albums: error },
          }));
        controller.abort();
      })
      .finally(() => {
        if (active) setHomeLoading((prev) => ({ ...prev, music: false }));
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [homeRetryCount.music]);

  useEffect(() => {
    const controller = new AbortController();
    fetchHomeGameContent(controller.signal)
      .then(({ content, errors }) => {
        if (controller.signal.aborted) return;
        setCategory((prev) => ({ ...prev, games: content }));
        setHomeErrors((prev) => ({ ...prev, games: errors }));
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error("Could not load home games:", error);
        setHomeErrors((prev) => ({
          ...prev,
          games: { genres: error, popular: error, consoles: error },
        }));
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setHomeLoading((prev) => ({ ...prev, games: false }));
        }
      });
    return () => controller.abort();
  }, [homeRetryCount.games]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    fetchFeaturedMusicContent(controller.signal)
      .then((content) => {
        if (active) {
          setFeaturedContent((prev) => ({ ...prev, music: content }));
          setFeaturedErrors((prev) => ({ ...prev, music: null }));
        }
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error("Could not load featured music:", error);
        if (active) setFeaturedErrors((prev) => ({ ...prev, music: error }));
      })
      .finally(() => {
        if (active) setIsFeaturedLoading((prev) => ({ ...prev, music: false }));
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [featuredRetryCount.music]);

  useEffect(() => {
    const controller = new AbortController();
    fetchFeaturedGameContent(controller.signal)
      .then((content) => {
        if (controller.signal.aborted) return;
        setFeaturedContent((prev) => ({ ...prev, games: content }));
        setFeaturedErrors((prev) => ({ ...prev, games: null }));
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error("Could not load featured games:", error);
        setFeaturedErrors((prev) => ({ ...prev, games: error }));
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsFeaturedLoading((prev) => ({ ...prev, games: false }));
        }
      });
    return () => controller.abort();
  }, [featuredRetryCount.games]);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(max-width: 800px)");
    const updateViewport = (event) => setIsCompactViewport(event.matches);
    const supportsModernListeners =
      typeof mediaQuery.addEventListener === "function";
    if (supportsModernListeners) {
      mediaQuery.addEventListener("change", updateViewport);
    } else {
      mediaQuery.addListener(updateViewport);
    }

    return () => {
      if (supportsModernListeners) {
        mediaQuery.removeEventListener("change", updateViewport);
      } else {
        mediaQuery.removeListener(updateViewport);
      }
    };
  }, []);

  useEffect(() => {
    const backgroundVideo = backgroundVideoRef.current;
    const introVideo = introVideoRef.current;
    if (!backgroundVideo || !introVideo) return;
    let backgroundWaiting = false;

    const syncIntroVideo = () => {
      if (backgroundVideo.readyState < 1 || introVideo.readyState < 1) return;

      const drift = introVideo.currentTime - backgroundVideo.currentTime;
      if (Math.abs(drift) > 0.3) {
        introVideo.currentTime = backgroundVideo.currentTime;
        introVideo.playbackRate = backgroundVideo.playbackRate;
      } else {
        introVideo.playbackRate = Math.max(
          0.95,
          Math.min(1.05, backgroundVideo.playbackRate - drift * 0.1),
        );
      }

      if (backgroundVideo.paused || backgroundWaiting) {
        if (!introVideo.paused) introVideo.pause();
      } else if (introVideo.paused && introVideo.readyState >= 2) {
        introVideo.play().catch((error) => {
          if (error.name !== "AbortError") {
            console.warn("Could not keep the intro video in sync:", error);
          }
        });
      }
    };

    const syncEvents = [
      "loadedmetadata",
      "timeupdate",
      "seeking",
      "seeked",
      "play",
      "pause",
      "ratechange",
      "canplay",
    ];
    syncEvents.forEach((event) => {
      backgroundVideo.addEventListener(event, syncIntroVideo);
      introVideo.addEventListener(event, syncIntroVideo);
    });

    const pauseIntroWhileBackgroundBuffers = () => {
      backgroundWaiting = true;
      introVideo.pause();
    };
    const resumeIntroWithBackground = () => {
      backgroundWaiting = false;
      syncIntroVideo();
    };
    backgroundVideo.addEventListener(
      "waiting",
      pauseIntroWhileBackgroundBuffers,
    );
    backgroundVideo.addEventListener("playing", resumeIntroWithBackground);
    syncIntroVideo();

    return () => {
      syncEvents.forEach((event) => {
        backgroundVideo.removeEventListener(event, syncIntroVideo);
        introVideo.removeEventListener(event, syncIntroVideo);
      });
      backgroundVideo.removeEventListener(
        "waiting",
        pauseIntroWhileBackgroundBuffers,
      );
      backgroundVideo.removeEventListener("playing", resumeIntroWithBackground);
    };
  }, [isCompactViewport]);

  return (
    <div className="homePage">
      <div className="welcome-tab">
        <Link className="homeBrand" to="/" aria-label="Show Me More home">
          <img
            src={`${import.meta.env.BASE_URL}imgs/SMM.png`}
            alt=""
            className="homeBrandIcon"
          />
          <span>Show Me More</span>
        </Link>
        <Link className="formbtn" to="/form">
          Start Exploring {"->"}
        </Link>
      </div>

      {/* Background Video Intro Section */}
      <div className="video-intro">
        <video
          ref={backgroundVideoRef}
          className="bg-video"
          autoPlay
          loop
          muted
          playsInline
        >
          <source
            src={`${import.meta.env.BASE_URL}imgs/SMM.mp4`}
            type="video/mp4"
          />
        </video>
        <div className="video-overlay"></div>
        <div className="homeHeroCopy">
          <p className="homeHeroEyebrow">ONE BIG DISCOVERY</p>
          <h1>Find your next favorite.</h1>
          <p className="homeHeroDescription">
            Explore a wide range of whatever you want then follow whatever
            catches your interest.
          </p>
          <Link className="homeHeroLink" to="/form">
            Build your search <span aria-hidden="true">{"->"}</span>
          </Link>
        </div>
        {!isCompactViewport && (
          <div className="introVideoFrame">
            <video
              ref={introVideoRef}
              className="introVideo"
              autoPlay
              loop
              muted
              playsInline
            >
              <source
                src={`${import.meta.env.BASE_URL}imgs/SMM.mp4`}
                type="video/mp4"
              />
            </video>
          </div>
        )}
      </div>

      <div className="homeExploreIntro">
        <h2 className="subtext">
          a little more than what you're looking for...
        </h2>
        <p>...So what are you looking for...?</p>
      </div>

      {/* Dynamic Category Blocks Container */}
      <div className="display-container">
        {Object.entries(category).map(
          ([mainCategory, subcategories], index) => (
            <React.Fragment key={mainCategory}>
              {index > 0 && (
                <div className="smm-divider-container" aria-hidden="true">
                  <span className="smm-divider-line" />
                  <span className="smm-divider-mark">SMM</span>
                  <span className="smm-divider-line" />
                </div>
              )}
              <FeaturedCategoryBlock
                mainCategory={mainCategory}
                content={featuredContent[mainCategory]}
                error={featuredErrors[mainCategory]}
                isLoading={isFeaturedLoading[mainCategory]}
                onRetry={() => {
                  setIsFeaturedLoading((prev) => ({
                    ...prev,
                    [mainCategory]: true,
                  }));
                  setFeaturedRetryCount((prev) => ({
                    ...prev,
                    [mainCategory]: prev[mainCategory] + 1,
                  }));
                }}
              />
              <CategoryBlock
                mainCategory={mainCategory}
                subcategories={subcategories}
                customImages={customImages}
                isLoading={homeLoading[mainCategory]}
                errors={homeErrors[mainCategory]}
                onRetry={() => {
                  setHomeLoading((prev) => ({ ...prev, [mainCategory]: true }));
                  setHomeRetryCount((prev) => ({
                    ...prev,
                    [mainCategory]: prev[mainCategory] + 1,
                  }));
                }}
              />
            </React.Fragment>
          ),
        )}
        <div className="smm-divider-container" aria-hidden="true">
          <span className="smm-divider-line" />
          <span className="smm-divider-mark">SMM</span>
          <span className="smm-divider-line" />
        </div>
        <FeaturedBooksBlock />
        <BooksCategoryBlock />
      </div>

      <footer className="homeFooter">
        <div className="homeFooterCopy">
          <p>KEEP UP WITH THE PROJECT</p>
          <span>See what&apos;s new.</span>
        </div>
        <Link className="patchNotesButton" to="/patch-notes">
          Read Patch Notes <span aria-hidden="true">{"->"}</span>
        </Link>
      </footer>
    </div>
  );
}
