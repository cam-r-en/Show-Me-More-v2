import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  customImages,
  fetchFeaturedContent,
  fetchHomeContent,
} from "../Components/homeAPI.js";
import FullCard from "../Components/fullCard/fullCard.jsx";
import {
  formatDisplayDate,
  getFallbackItemImage,
  getHighResolutionArtworkUrl,
} from "../Components/fullCard/utility.js";
import ApiError from "../Components/ApiError.jsx";
import "./Home.css";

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
        query: [name],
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
      // Popular game cards become a Similar Title search for that selected RAWG game.
      return {
        category: "Games",
        subcategory: "titles",
        subfield: "Similar Title",
        query: [name],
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

  const rawgCollection = {
    genres: "genres",
    popular: "games",
    consoles: "platforms",
  }[subcategory];

  return rawgCollection
    ? `https://rawg.io/${rawgCollection}/${encodeURIComponent(item.slug)}`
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
    item.type === "artist"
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
      className="featuredCard"
      type="button"
      onClick={() => onSelect(item)}
      aria-label={`Show details for ${item.name}`}
    >
      {content}
    </button>
  );
}

function FeaturedRow({ title, description, items, onSelect, hideHeading = false }) {
  return (
    <section className="featuredRow">
      {!hideHeading && (
        <div className="featuredRowHeading">
          <div>
            <h3>{title}</h3>
            <p>{description}</p>
          </div>
          {items.length > 0 && (
            <span className="featuredRowCount">{items.length}</span>
          )}
        </div>
      )}
      {items.length > 0 ? (
        <div className="featuredGrid">
          {items.map((item, index) => (
            <FeaturedCard
              key={`${item.id || item.name}-${index}`}
              item={item}
              onSelect={onSelect}
            />
          ))}
        </div>
      ) : (
        <p className="featuredEmpty">No matching items are available right now.</p>
      )}
    </section>
  );
}

function FeaturedCategoryBlock({
  mainCategory,
  content,
  error,
  isLoading,
  isCompactViewport,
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
          description: "Artists appearing most often across current iTunes Store charts.",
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
          } for ${platform}, with PC versions allowed.`,
          items,
        })),
        {
          title: "Most Popular Steam Games",
          description:
            "Most-added Steam games across all release years; titles may also appear on consoles.",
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
          <h2
            className="featuredTitle"
            id={`featured-${mainCategory}-title`}
          >
            FEATURED {mainCategory.toUpperCase()}
          </h2>
          <p className="featuredDescription">
            {isMusic
              ? "Current US iTunes Store charts, with artists ranked by chart appearances."
              : "RAWG popularity for 2020s console exclusives (PC releases allowed) and Steam games from all years; Adults Only and unrated games are omitted."}
          </p>
        </div>

        <div className="featuredContent">
          {isLoading ? (
            <p className="featuredLoading" role="status">
              Loading featured {mainCategory}...
            </p>
          ) : error ? (
            <ApiError error={error} onRetry={onRetry} compact />
          ) : isCompactViewport ? (
            <div className="featuredMobileCarousel">
              <div className="subcategoryTag featuredMobileNav">
                <button
                  type="button"
                  aria-label={`Previous featured ${mainCategory} category`}
                  onClick={() => changeActiveRow(-1, "left")}
                >
                  {"<"}
                </button>
                <div className="featuredMobileNavHeading" aria-live="polite">
                  <span className="subcategoryTitle">
                    {activeRow.title}
                  </span>
                  <span className="featuredMobilePosition">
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
              <p className="featuredMobileDescription">
                {activeRow.description}
              </p>
              <div
                className={`featuredMobileRow slide-${direction}`}
                key={activeRow.title}
              >
                <FeaturedRow
                  {...activeRow}
                  hideHeading
                  onSelect={setSelectedItem}
                />
              </div>
            </div>
          ) : (
            <div className="featuredRows featuredDesktopRows">
              {rows.map((row) => (
                <FeaturedRow
                  key={row.title}
                  {...row}
                  onSelect={setSelectedItem}
                />
              ))}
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
function CategoryBlock({ mainCategory, subcategories, customImages }) {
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
      : "Explore game worlds, genres, and console exclusives. (Sourced from RAWG)";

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
              {currentItems.length > 0 ? (
                currentItems.map((item, i) => (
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
                      className={`cardImage${item.type === "artist" ? " artistImage" : ""}`}
                      loading="lazy"
                      decoding="async"
                      onError={(event) => {
                        event.currentTarget.onerror = null;
                        event.currentTarget.src = getFallbackItemImage(item);
                      }}
                    />
                    <p className="cardName">{item.name}</p>
                  </div>
                ))
              ) : (
                <p>No items available</p>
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
        onNavigate={() => {
          const searchState = getHomeSearchState(
            selectedItem,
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
  const [isFeaturedLoading, setIsFeaturedLoading] = useState(true);
  const [featuredRetryCount, setFeaturedRetryCount] = useState(0);

  // Fetch initial home screen data when component mounts
  useEffect(() => {
    fetchHomeContent()
      .then((data) => setCategory(data))
      .catch((err) => console.error("Fetch error:", err));
  }, []);

  useEffect(() => {
    let isMounted = true;
    fetchFeaturedContent()
      .then(({ music, musicError, games, gamesError }) => {
        if (!isMounted) return;
        setFeaturedContent({ music, games });
        setFeaturedErrors({ music: musicError, games: gamesError });
      })
      .catch((error) => {
        console.error("Could not load featured home content:", error);
        if (isMounted) {
          setFeaturedErrors({ music: error, games: error });
        }
      })
      .finally(() => {
        if (isMounted) setIsFeaturedLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [featuredRetryCount]);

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
                isLoading={isFeaturedLoading}
                isCompactViewport={isCompactViewport}
                onRetry={() => {
                  setIsFeaturedLoading(true);
                  setFeaturedRetryCount((count) => count + 1);
                }}
              />
              <CategoryBlock
                mainCategory={mainCategory}
                subcategories={subcategories}
                customImages={customImages}
              />
            </React.Fragment>
          ),
        )}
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
