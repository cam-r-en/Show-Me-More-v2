import React, { useEffect, useState } from "react";
import { useLocation, Link, useNavigate } from "react-router-dom";
import {
  fetchResultsByCategory,
  fetchMoreGenreResults,
  fetchMoreGameResults,
} from "../Components/itemResults/apiFetcher.js";
import ApiError from "../Components/ApiError.jsx";
import FullCard from "../Components/fullCard/fullCard.jsx";
import { FALLBACK_GAME_IMAGE } from "../Components/itemResults/gameResults.js";
import { getHighResolutionArtworkUrl } from "../Components/fullCard/utility.js";
import "./Results.css";

const PAGE_SIZE = 30; // Number of items fetched per "Load More" click
const getResultImage = (item) =>
  getHighResolutionArtworkUrl(
    item.imageUrl || (item.type === "game" ? FALLBACK_GAME_IMAGE : ""),
  );

function getSelectedFilterValues(values) {
  const options = Array.isArray(values) ? values : values ? [values] : [];
  return [...new Set(
    options
      .filter(
        (value) => value !== null && value !== undefined && value !== "",
      )
      .map(String),
  )];
}

export default function Results() {
  const location = useLocation();
  const navigate = useNavigate();

  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState({}); // Loading state per group
  const [loadMoreErrors, setLoadMoreErrors] = useState({});
  const [error, setError] = useState(null);
  const [retryCount, setRetryCount] = useState(0);
  const [selectedItem, setSelectedItem] = useState(null);

  // Current offsets and exhausted status for each group
  const [groupOffsets, setGroupOffsets] = useState({});
  const [exhaustedGroups, setExhaustedGroups] = useState({});
  const [initialItemCounts, setInitialItemCounts] = useState({});
  // Track collapse state per result group so console families can be expanded independently.
  const [collapsedGroups, setCollapsedGroups] = useState({});

  useEffect(() => {
    const searchData = location.state || {};

    async function loadData() {
      try {
        setLoading(true);
        setError(null);
        setLoadMoreErrors({});
        const data = await fetchResultsByCategory(searchData);
        setResults(data || []);

        // Keep the music offset, while game groups track their RAWG page directly.
        const initialOffsets = {};
        const initialExhausted = {};
        const initialCounts = {};
        (data || []).forEach((group, index) => {
          initialOffsets[index] =
            searchData.category === "Games"
              ? group.items?.length || 100
              : group.rawCount ?? PAGE_SIZE;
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
        setError(err);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [location.state, retryCount]);

  if (loading) {
    return (
      <div
        className="results-loading"
        role="status"
        aria-label="Loading search results"
      >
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
      </div>
    );
  }
  if (error) {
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
      if (location.state?.category === "Games") {
        // Game groups carry their own RAWG request and page number for pagination.
        const moreResults = await fetchMoreGameResults(results[groupIndex]);
        const currentGroup = results[groupIndex];
        // Avoid duplicate cards if RAWG includes an item already shown on an earlier page.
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
      );

      if (moreResults.rawCount === 0 || moreResults.hasMore === false) {
        if (moreResults.rawCount > 0) {
          setResults((prevResults) => {
            const newResults = [...prevResults];
            const currentGroupItems = newResults[groupIndex].items;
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
      console.error("Failed to load more items:", err);
      setLoadMoreErrors((prev) => ({ ...prev, [groupIndex]: err }));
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

      {/* Grouped Subgenres */}
      {results.length === 0 ? (<p className="no-results"> No results found. </p>)
      : isGrouped ? (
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

          return (
            <div
              key={groupKey}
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

              {group.sourceItem && (
                /* Show the exact searched card separately from the recommendations below it. */
                <div className="sourceItemSection">
                  <p className="sourceItemLabel">Searched item</p>
                  <div className="r-card-grid sourceItemGrid">
                    <div
                      className="r-card sourceItemCard"
                      onClick={() => setSelectedItem(group.sourceItem)}
                      style={{ cursor: "pointer" }}
                    >
                      {getResultImage(group.sourceItem) && (
                        <img
                          src={getResultImage(group.sourceItem)}
                          alt={group.sourceItem.title}
                          loading="lazy"
                          decoding="async"
                          className={
                            group.sourceItem.type === "artist"
                              ? "artistImage"
                              : undefined
                          }
                        />
                      )}
                      <div className="r-card-content">
                        <h4>{group.sourceItem.title}</h4>
                        {(group.sourceItem.artist ||
                          group.sourceItem.subtitle) && (
                          <p className="sourceItemSubtitle">
                            {group.sourceItem.artist ||
                              group.sourceItem.subtitle}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="resultsDivider" role="separator">
                    <span>{group.recommendationLabel || "Similar results"}</span>
                  </div>
                </div>
              )}

              {group.items.length === 0 && (
                <p className="no-results">
                  {group.recommendationLabel
                    ? `No ${group.recommendationLabel.toLowerCase()} found.`
                    : "No similar results found."}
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
                        className={
                          item.type === "artist" ? "artistImage" : undefined
                        }
                      />
                    )}
                    <div className="r-card-content">
                      <h4>{item.title}</h4>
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
            location.state?.category === "Games" ||
            itemToNavigate.type === "game"
          ) {
            // Reuse the Similar Title flow when asking RAWG for games like this one.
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