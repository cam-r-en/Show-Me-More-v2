import React, { useEffect, useRef, useState } from "react";
import { useLocation, Link, useNavigate } from "react-router-dom";
import {
  fetchResultsByCategory,
  fetchMoreGenreResults,
  fetchMoreGameResults,
  fetchMoreBookResults,
} from "../Components/itemResults/apiFetcher.js";
import ApiError from "../Components/ApiError.jsx";
import FullCard from "../Components/fullCard/fullCard.jsx";
import {
  getFallbackItemImage,
  getHighResolutionArtworkUrl,
} from "../Components/fullCard/utility.js";
import "./Results.css";

const PAGE_SIZE = 30; // Number of items fetched per "Load More" click
const getResultImage = (item) =>
  getHighResolutionArtworkUrl(
    item.imageUrl ||
      (["game", "book", "book-author"].includes(item.type)
        ? getFallbackItemImage(item)
        : ""),
  );
const getResultImageClass = (item) =>
  item.type === "game"
    ? "gameImage"
    : item.type === "book"
      ? "bookImage"
      : ["artist", "book-author"].includes(item.type)
        ? "artistImage"
        : undefined;
const handleResultImageError = (event, item) => {
  event.currentTarget.onerror = null;
  event.currentTarget.src = getFallbackItemImage(item);
};

function getSelectedFilterValues(values) {
  const options = Array.isArray(values) ? values : values ? [values] : [];
  return [
    ...new Set(
      options
        .filter(
          (value) => value !== null && value !== undefined && value !== "",
        )
        .map(String),
    ),
  ];
}

function ResultsLoading({ searchData }) {
  const [messageIndex, setMessageIndex] = useState(0);
  const subcategory = (searchData.subcategory || "").toLowerCase();
  const isArtistImageSearch =
    searchData.category === "Music" && /artist|genre/.test(subcategory);
  const content =
    searchData.category === "Games"
      ? { items: "games", images: "game artwork" }
      : searchData.category === "Music"
        ? {
            items: subcategory.includes("artist")
              ? "artists"
              : subcategory.includes("album")
                ? "albums"
                : subcategory.includes("song")
                  ? "songs"
                  : "music",
            images: subcategory.includes("artist")
              ? "artist images"
              : subcategory.includes("album")
                ? "album covers"
                : subcategory.includes("song")
                  ? "song artwork"
                  : "music artwork",
          }
        : { items: "results", images: "artwork" };
  const messages = [
    `Loading ${content.items}...`,
    "Finding some good picks...",
    `Gathering ${content.images}...`,
    "Digging a little deeper...",
  ];
  const messageCount = messages.length;

  useEffect(() => {
    const timer = setInterval(
      () => setMessageIndex((index) => (index + 1) % messageCount),
      3000,
    );
    return () => clearInterval(timer);
  }, [messageCount]);

  return (
    <div className="results-loading" role="status" aria-live="polite">
      <div className="results-loading-content">
        <div className="results-loading-mark" aria-hidden="true">
          <span className="results-loading-word">
            <span className="results-loading-letter">S</span>
            <span className="results-loading-letter">h</span>
            <span className="results-loading-letter">o</span>
            <span className="results-loading-letter">w</span>
            <span className="results-loading-letter results-loading-space">
              M
            </span>
            <span className="results-loading-letter">e</span>
          </span>
          <span className="results-loading-dots">
            <span className="results-loading-dot">.</span>
            <span className="results-loading-dot">.</span>
            <span className="results-loading-dot">.</span>
          </span>
        </div>
        <span className="results-loading-sr">Finding your results.</span>
        <p className="results-loading-title" aria-hidden="true">
          {messages[messageIndex]}
        </p>
        <p className="results-loading-message">
          {isArtistImageSearch
            ? "We’re finding matches and gathering artist images. Requests are spaced out to avoid overloading providers, and a high volume of requests may cause longer waits—even on a later search."
            : "We’re searching our sources and gathering details. High request volumes or busy providers may cause longer waits."}
        </p>
      </div>
    </div>
  );
}

export default function Results() {
  const location = useLocation();
  const navigate = useNavigate();

  const [results, setResults] = useState([]);
  const [partialSources, setPartialSources] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState({}); // Loading state per group
  const [loadMoreErrors, setLoadMoreErrors] = useState({});
  const [error, setError] = useState(null);
  const [retryCount, setRetryCount] = useState(0);
  const [selectedItem, setSelectedItem] = useState(null);
  const searchControllerRef = useRef(null);

  // Current offsets and exhausted status for each group
  const [groupOffsets, setGroupOffsets] = useState({});
  const [exhaustedGroups, setExhaustedGroups] = useState({});
  const [initialItemCounts, setInitialItemCounts] = useState({});
  // Track collapse state per result group so console families can be expanded independently.
  const [collapsedGroups, setCollapsedGroups] = useState({});

  // Start a cancellable search and initialize pagination for each result group.
  useEffect(() => {
    const searchData = location.state || {};
    const controller = new AbortController();
    searchControllerRef.current = controller;

    async function loadData() {
      try {
        setLoading(true);
        setError(null);
        setResults([]);
        setPartialSources([]);
        setLoadMoreErrors({});
        const data = await fetchResultsByCategory(searchData, {
          signal: controller.signal,
          onSourceItem: (item, index) => {
            if (!controller.signal.aborted) {
              setPartialSources((previous) => {
                const next = [...previous];
                next[index] = item;
                return next;
              });
            }
          },
        });
        if (controller.signal.aborted) return;
        setResults(data || []);

        // Keep the music offset, while game groups track their provider page directly.
        const initialOffsets = {};
        const initialExhausted = {};
        const initialCounts = {};
        (data || []).forEach((group, index) => {
          initialOffsets[index] =
            searchData.category === "Games"
              ? group.items?.length || 100
              : (group.rawCount ?? PAGE_SIZE);
          initialCounts[index] = group.items?.length || 0;
          initialExhausted[index] =
            typeof group.hasMore === "boolean"
              ? !group.hasMore
              : searchData.category === "Games"
                ? !group.hasMore
                : typeof group.rawCount === "number" &&
                  group.rawCount < PAGE_SIZE;
        });
        setGroupOffsets(initialOffsets);
        setExhaustedGroups(initialExhausted);
        setInitialItemCounts(initialCounts);
        setCollapsedGroups({});
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err);
          setLoading(false);
          controller.abort();
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    loadData();
    return () => controller.abort();
  }, [location.state, retryCount]);

  if (loading) {
    return (
      <ResultsLoading
        key={`${location.key}-${retryCount}`}
        searchData={location.state || {}}
      />
    );
  }
  if (error && !partialSources.some(Boolean)) {
    return (
      <main className="results-page">
        <div className="r-top">
          <h2 className="r-title">Let&apos;s See...</h2>
          <Link to="/form" className="form-button">
            {"<-"} Let&apos;s Try Something Different
          </Link>
        </div>
        <ApiError
          error={error}
          category={location.state?.category}
          onRetry={() => setRetryCount((count) => count + 1)}
        />
      </main>
    );
  }

  const isGrouped =
    Array.isArray(results) && results[0]?.subgenreName !== undefined;
  const searchData = location.state || {};
  const selectedGameFilters =
    searchData.category === "Games"
      ? [
          {
            label: "Genres",
            values: getSelectedFilterValues(
              searchData.genres || searchData.favoriteGenres,
            ),
          },
          {
            label: "Platforms",
            values: getSelectedFilterValues(
              searchData.platforms || searchData.preferrableConsole,
            ),
          },
          {
            label: "Developers / Publishers",
            values: getSelectedFilterValues(
              searchData.developers || searchData.preferrableDevelopers,
            ),
          },
          {
            label: "Age Ratings",
            values: getSelectedFilterValues(
              searchData.ageRatings || searchData.ageRating,
            ),
          },
          ...(searchData.includeAdultOnlyGames
            ? [{ label: "Adults Only Games", values: ["Included"] }]
            : []),
        ].filter((filter) => filter.values.length > 0)
      : [];

  // Handle fetching more items
  const handleLoadMore = async (groupIndex) => {
    // Fallback to 100 if offset hasn't been set yet
    const currentOffset = groupOffsets[groupIndex] ?? 100;
    if (loadingMore[groupIndex]) return; // Prevent concurrent double-clicks

    setLoadingMore((prev) => ({ ...prev, [groupIndex]: true }));
    setLoadMoreErrors((prev) => ({ ...prev, [groupIndex]: null }));

    try {
      if (["Games", "Books"].includes(location.state?.category)) {
        // Game and book groups carry their own provider request and page number.
        const fetchMore =
          location.state.category === "Books"
            ? fetchMoreBookResults
            : fetchMoreGameResults;
        const moreResults = await fetchMore(results[groupIndex], {
          signal: searchControllerRef.current?.signal,
        });
        const currentGroup = results[groupIndex];
        // Avoid duplicate cards if a game was already shown on an earlier page.
        const existingIds = new Set(currentGroup.items.map((item) => item.id));
        const uniqueItems = moreResults.items.filter(
          (item) => !existingIds.has(item.id),
        );
        setResults((prevResults) => {
          const nextResults = [...prevResults];
          nextResults[groupIndex] = {
            ...currentGroup,
            items: [...currentGroup.items, ...uniqueItems],
            page: moreResults.page,
            hasMore: moreResults.hasMore,
            request: moreResults.request || currentGroup.request,
          };
          return nextResults;
        });
        setCollapsedGroups((prev) => ({ ...prev, [groupIndex]: false }));
        if (!moreResults.hasMore) {
          setExhaustedGroups((prev) => ({ ...prev, [groupIndex]: true }));
        }
        return;
      }

      const currentGroup = results[groupIndex];
      const moreResults = await fetchMoreGenreResults(
        currentGroup.pagination,
        currentOffset,
        PAGE_SIZE,
        [
          ...currentGroup.items,
          ...(currentGroup.sourceItem ? [currentGroup.sourceItem] : []),
        ],
        { signal: searchControllerRef.current?.signal },
      );

      if (moreResults.rawCount === 0 || moreResults.hasMore === false) {
        if (moreResults.rawCount > 0) {
          setResults((prevResults) => {
            const newResults = [...prevResults];
            const currentGroupItems = newResults[groupIndex].items;
            const existingIds = new Set(
              currentGroupItems.map((item) => item.id),
            );
            const uniqueNewItems = moreResults.items.filter(
              (item) => !existingIds.has(item.id),
            );
            newResults[groupIndex] = {
              ...newResults[groupIndex],
              items: [...currentGroupItems, ...uniqueNewItems],
              hasMore: moreResults.hasMore,
            };
            return newResults;
          });
          setGroupOffsets((prev) => ({
            ...prev,
            [groupIndex]: currentOffset + PAGE_SIZE,
          }));
          setCollapsedGroups((prev) => ({ ...prev, [groupIndex]: false }));
        }
        setExhaustedGroups((prev) => ({ ...prev, [groupIndex]: true }));
      } else {
        setResults((prevResults) => {
          const newResults = [...prevResults];
          const currentGroupItems = newResults[groupIndex].items;

          // Create a Set of existing item IDs to prevent duplicates
          const existingIds = new Set(currentGroupItems.map((item) => item.id));
          const uniqueNewItems = moreResults.items.filter(
            (item) => !existingIds.has(item.id),
          );

          newResults[groupIndex] = {
            ...newResults[groupIndex],
            items: [...currentGroupItems, ...uniqueNewItems],
            hasMore: moreResults.hasMore,
          };
          return newResults;
        });
        // Advance by the raw page size, even if every result on this page was filtered out.
        setGroupOffsets((prev) => ({
          ...prev,
          [groupIndex]: currentOffset + PAGE_SIZE,
        }));
      }
    } catch (err) {
      if (err?.name !== "AbortError") {
        console.error("Failed to load more items:", err);
        setLoadMoreErrors((prev) => ({ ...prev, [groupIndex]: err }));
      }
    } finally {
      setLoadingMore((prev) => ({ ...prev, [groupIndex]: false }));
    }
  };

  const formatItemForModal = (item) => {
    if (!item) return null;
    return {
      ...item,
      name: item.name || item.title,
      image: item.imageUrl || item.image,
      followers:
        item.followers ||
        (item.listeners ? `${item.listeners} listeners` : null),
      subtitle: item.subtitle,
      matchScore: item.matchScore,
    };
  };

  return (
    <div className="results-page">
      <div className="r-top">
        <h2 className="r-title">Let's See...</h2>
        <Link to="/form" className="form-button">
          {"<-"} Let's Try Something Different
        </Link>
      </div>

      {selectedGameFilters.length > 0 && (
        <section
          className="game-filter-summary"
          aria-label="Selected game filters"
        >
          <h3>Filters You Chose</h3>
          <div className="game-filter-list">
            {selectedGameFilters.map((filter) => (
              <div className="game-filter-detail" key={filter.label}>
                <h4>{filter.label}</h4>
                <p>{filter.values.join(", ")}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {error && partialSources.some(Boolean) && (
        <section className="sourceItemSection" aria-label="Searched items">
          <p className="sourceItemLabel">Searched items</p>
          <div className="r-card-grid sourceItemGrid">
            {partialSources.filter(Boolean).map((item, index) => (
              <div
                key={`${item.id}-${index}`}
                className="r-card sourceItemCard"
                role="button"
                tabIndex={0}
                onClick={() => setSelectedItem(item)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    setSelectedItem(item);
                  }
                }}
              >
                {getResultImage(item) && (
                  <img
                    src={getResultImage(item)}
                    alt={item.title}
                    className={getResultImageClass(item)}
                    onError={(event) => handleResultImageError(event, item)}
                  />
                )}
                <div className="r-card-content">
                  <h4>{item.title}</h4>
                  {(item.artist || item.subtitle) && (
                    <p className="sourceItemSubtitle">{item.artist || item.subtitle}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
          {error && (
            <ApiError
              error={error}
              category={searchData.category}
              onRetry={() => setRetryCount((count) => count + 1)}
            />
          )}
        </section>
      )}

      {/* Grouped Subgenres */}
      {loading || error ? null : results.length === 0 ? (
        <p className="no-results"> No results found. </p>
      ) : isGrouped ? (
        results.map((group, groupIndex) => {
          const groupKey = group.subgenreName || groupIndex;
          const isExhausted = exhaustedGroups[groupIndex];
          const isLoadingMore = loadingMore[groupIndex];
          const initialItemCount =
            initialItemCounts[groupIndex] ?? group.items.length;
          const isCollapsed = collapsedGroups[groupIndex] || false;
          const visibleItems = isCollapsed
            ? group.items.slice(0, initialItemCount)
            : group.items;
          const sourceItems =
            group.sourceItems || (group.sourceItem ? [group.sourceItem] : []);

          return (
            <div
              key={`${groupKey}-${groupIndex}`}
              className={`subgenre-group${group.kind === "same-title" ? " same-title-group" : ""}`}
            >
              <h3 className="r-sub">
                {group.heading || group.subgenreName.toUpperCase()}
              </h3>
              {group.kind === "same-title" && (
                <div className="same-title-intro">
                  <span className="same-title-kicker">Title twins</span>
                  <p>{group.description}</p>
                </div>
              )}

              {sourceItems.length > 0 && (
                /* Show the exact searched card separately from the recommendations below it. */
                <div className="sourceItemSection">
                  <p className="sourceItemLabel">Searched item</p>
                  {group.sourceNote && (
                    <p className="book-source-note">{group.sourceNote}</p>
                  )}
                  <div
                    className={`r-card-grid sourceItemGrid${group.sourceItems ? " book-source-grid" : ""}`}
                  >
                    {sourceItems.map((sourceItem, sourceIndex) => (
                      <div
                        key={sourceItem.id || sourceIndex}
                        className="r-card sourceItemCard"
                        onClick={() => setSelectedItem(sourceItem)}
                        style={{ cursor: "pointer" }}
                      >
                        {getResultImage(sourceItem) && (
                          <img
                            src={getResultImage(sourceItem)}
                            alt={sourceItem.title}
                            loading="lazy"
                            decoding="async"
                            onError={(event) =>
                              handleResultImageError(event, sourceItem)
                            }
                            className={getResultImageClass(sourceItem)}
                          />
                        )}
                        <div className="r-card-content">
                          <h4>{sourceItem.title}</h4>
                          {(sourceItem.artist || sourceItem.subtitle) && (
                            <p className="sourceItemSubtitle">
                              {sourceItem.artist || sourceItem.subtitle}
                            </p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="resultsDivider" role="separator">
                    <span>
                      {group.recommendationLabel || "Similar results"}
                    </span>
                  </div>
                </div>
              )}

              {group.items.length === 0 && (
                <p className="no-results">
                  {group.emptyMessage ||
                    (group.recommendationLabel
                      ? `No ${group.recommendationLabel.toLowerCase()} found.`
                      : "No similar results found.")}
                </p>
              )}

              <div className="r-card-grid">
                {visibleItems.map((item, itemIndex) => (
                  <div
                    key={item.id || itemIndex}
                    className={`r-card${group.kind === "same-title" ? " same-title-album-card" : ""}`}
                    onClick={() => setSelectedItem(item)}
                    style={{ cursor: "pointer" }}
                  >
                    {getResultImage(item) && (
                      <img
                        src={getResultImage(item)}
                        alt={item.title}
                        loading="lazy"
                        decoding="async"
                        onError={(event) => handleResultImageError(event, item)}
                        className={getResultImageClass(item)}
                      />
                    )}
                    <div className="r-card-content">
                      <h4>{item.title}</h4>
                      {item.type === "book" && item.author && (
                        <p className="card-subtitle">by {item.author}</p>
                      )}
                      {group.kind === "same-title" && item.artist && (
                        <p className="same-title-artist">by {item.artist}</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Dynamic Load More / Out of Results Button */}
              {group.kind !== "same-title" && (
                <div className="toggle-btn-container">
                  {loadMoreErrors[groupIndex] && (
                    <ApiError
                      error={loadMoreErrors[groupIndex]}
                      category={searchData.category}
                      compact
                      onRetry={() => handleLoadMore(groupIndex)}
                    />
                  )}
                  {/* Load More fetches another page; Show Less only hides already-loaded cards. */}
                  {group.items.length > initialItemCount && (
                    <button
                      className="toggle-more-btn"
                      onClick={() =>
                        setCollapsedGroups((prev) => ({
                          ...prev,
                          [groupIndex]: !isCollapsed,
                        }))
                      }
                    >
                      {isCollapsed ? "Show More Results ↓" : "Show Less ↑"}
                    </button>
                  )}
                  {isExhausted ? (
                    <p className="exhausted-text">End of the line!</p>
                  ) : (
                    <button
                      className="toggle-more-btn"
                      onClick={() => handleLoadMore(groupIndex)}
                      disabled={isLoadingMore}
                    >
                      {isLoadingMore
                        ? "Loading more..."
                        : "Load More Results ↓"}
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })
      ) : (
        /* Flat Item List fallback */
        <div className="r-card-grid">
          {results.map((item, index) => (
            <div
              key={item.id || index}
              className="r-card"
              onClick={() => setSelectedItem(item)}
              style={{ cursor: "pointer" }}
            >
              {getResultImage(item) && (
                <img
                  src={getResultImage(item)}
                  alt={item.title}
                  loading="lazy"
                  decoding="async"
                  onError={(event) => handleResultImageError(event, item)}
                  className={getResultImageClass(item)}
                />
              )}
              <h4>{item.title}</h4>
              {item.subtitle && (
                <p className="card-subtitle">{item.subtitle}</p>
              )}
              {item.followers && (
                <p className="card-followers">👥 {item.followers} followers</p>
              )}
            </div>
          ))}
        </div>
      )}

      <FullCard
        item={formatItemForModal(selectedItem)}
        onClose={() => setSelectedItem(null)}
        onNavigate={(targetItem) => {
          const itemToNavigate = targetItem || selectedItem;
          if (!itemToNavigate) return;

          const itemName = itemToNavigate.name || itemToNavigate.title;
          if (!itemName) return;

          setSelectedItem(null);

          if (
            location.state?.category === "Books" ||
            itemToNavigate.type === "book"
          ) {
            const isBookAuthor = itemToNavigate.type === "book-author";
            navigate("/results", {
              state: {
                category: "Books",
                bookType: itemToNavigate.bookType || location.state?.bookType,
                query: isBookAuthor ? [] : [itemToNavigate],
                genres: [],
                authors: isBookAuthor ? [itemToNavigate] : [],
                series: [],
              },
            });
            return;
          }

          if (
            location.state?.category === "Games" ||
            itemToNavigate.type === "game"
          ) {
            // Reuse the Similar Title flow for games like this one.
            navigate("/results", {
              state: {
                category: "Games",
                subcategory: "titles",
                subfield: "Similar Title",
                query: [itemName],
                genres: [],
                platforms: [],
              },
            });
            return;
          }

          if (itemToNavigate.type === "song") {
            navigate("/results", {
              state: {
                category: "Music",
                subcategory: "songs",
                subfield: "Similar Songs",
                // Keep the selected track ID and artist so lookup resolves this exact song.
                query: [itemToNavigate],
                none: [],
                lengths: [],
              },
            });
            return;
          }

          if (itemToNavigate.type === "album") {
            navigate("/results", {
              state: {
                category: "Music",
                subcategory: "albums",
                subfield: "Similar Albums",
                // Retain provider IDs and credits for catalog-based matching.
                query: [itemToNavigate],
                none: [],
                lengths: ["Doesn't Matter"],
              },
            });
            return;
          }

          navigate("/results", {
            state: {
              category: "Music",
              subcategory: "artists",
              subfield: "Similar Artists",
              // Retain the artist ID so track-credit lookup can use the catalog.
              query: [itemToNavigate],
              none: [],
              lengths: [],
            },
          });
        }}
      />
    </div>
  );
}
