import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import FORM_OPTIONS from "../Components/form.js";
import { fetchSearchSuggestions } from "../Components/itemResults/apiFetcher.js";
import ApiError, { ErrorMaintenanceNote } from "../Components/ApiError.jsx";
import {
  getFallbackItemImage,
  getHighResolutionArtworkUrl,
} from "../Components/fullCard/utility.js";
import "./Form.css";

function SuggestionList({ suggestionType, textInput, state, category, onRetry, onSelect }) {
  if (!suggestionType || textInput.trim().length < 2 || !state) return null;
  return (
    <div className="suggestionList" role="listbox">
      {state.loading && <p className="suggestionMessage" role="status">Searching...</p>}
      {!state.loading && state.error && (
        <ApiError error={state.error} category={category} compact onRetry={onRetry} />
      )}
      {!state.loading && !state.error && state.items.map((suggestion) => {
        const description = suggestion.type === "game"
          ? [suggestion.released, suggestion.platforms].filter(Boolean).join(" · ")
          : suggestion.subtitle;
        return (
          <button
            key={`${suggestion.type}-${suggestion.id}`}
            type="button"
            className="suggestionOption"
            role="option"
            aria-selected="false"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onSelect(suggestion)}
          >
            {suggestion.imageUrl || ["book", "book-author"].includes(suggestion.type) ? (
              <img
                src={getHighResolutionArtworkUrl(suggestion.imageUrl || getFallbackItemImage(suggestion))}
                alt=""
                onError={(event) => {
                  event.currentTarget.onerror = null;
                  event.currentTarget.src = getFallbackItemImage(suggestion);
                }}
                className={["artist", "book-author"].includes(suggestion.type) ? "artistImage" : undefined}
              />
            ) : <span className="suggestionImagePlaceholder" aria-hidden="true" />}
            <span className="suggestionText">
              <strong>{suggestion.title}</strong>
              {description && <small>{description}</small>}
            </span>
          </button>
        );
      })}
      {!state.loading && !state.error && state.searched && state.items.length === 0 && (
        <p className="suggestionMessage">
          {suggestionType === "album"
            ? "No matching albums found. Check the spelling and try including both the album title and artist."
            : "No matching items found. Check the spelling or try a different search."}
        </p>
      )}
    </div>
  );
}

export default function Form() {
  // Main form states for tracking user selections and inputs
  const [category, setCategory] = useState("");
  const [subcategory, setSubCategory] = useState("");
  const [subfield, setSubField] = useState("");
  const [query, setQuery] = useState([]); // List of custom text input items
  const [textInput, setTextInput] = useState("");
  const [suggestionState, setSuggestionState] = useState({
    query: "",
    items: [],
    loading: false,
    searched: false,
    error: "",
  });
  const [suggestionRetryCount, setSuggestionRetryCount] = useState(0);
  // Track checkbox selections grouped by field ID (e.g., { genreTitles: [...], length: [...] })
  const [selectedCheckboxes, setSelectedCheckboxes] = useState({});
  const [includeAdultOnlyGames, setIncludeAdultOnlyGames] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();

  // --- DYNAMIC OPTION LOOKUPS ---
  // Find data for the currently selected main category
  const selectedCategoryData = FORM_OPTIONS.find(
    (option) => option.value === category,
  );
  // Find data for the currently selected subcategory
  const selectedSubCategoryData = selectedCategoryData?.subOptions.find(
    (subOption) => subOption.value === subcategory,
  );
  // Locate any nested subfields tied to the active radio button selection
  const subfieldSource = selectedSubCategoryData?.fields.find(
    (field) => field.subfields && field.subfields[subfield],
  );
  const selectedSubFieldData = subfieldSource?.subfields[subfield];
  const selectedAgeRatings = selectedCheckboxes.ageRating || [];
  const showAdultOnlyOption =
    category === "Games" &&
    (selectedAgeRatings.some((rating) =>
      ["M (Mature)", "Any"].includes(rating),
    ) ||
      (selectedCheckboxes.favoriteGenres || []).includes("Any") ||
      (subcategory === "titles" && subfield === "Similar Title"));
  const suggestionType = selectedSubFieldData?.find(
    (field) => field.type === "text",
  )?.suggestionType;
  const currentSuggestionState =
    suggestionState.query === textInput.trim() && suggestionState.type === suggestionType ? suggestionState : null;

  useEffect(() => {
    // Debounce provider lookups while typing and ignore responses for stale queries.
    const searchTerm = textInput.trim();
    if (!suggestionType || searchTerm.length < 2) return undefined;

    let active = true;
    const controller = new AbortController();
    const timeoutId = setTimeout(async () => {
      if (active) {
        setSuggestionState({
          query: searchTerm,
          type: suggestionType,
          items: [],
          loading: true,
          searched: false,
          error: "",
        });
      }

      try {
        const results = await fetchSearchSuggestions(suggestionType, searchTerm, { signal: controller.signal });
        if (active) {
          setSuggestionState({
            query: searchTerm,
            type: suggestionType,
            items: results,
            loading: false,
            searched: true,
            error: "",
          });
        }
      } catch (suggestionError) {
        if (active) {
          setSuggestionState({
            query: searchTerm,
            type: suggestionType,
            items: [],
            loading: false,
            searched: true,
            error: suggestionError.message,
          });
        }
      }
    }, 300);

    return () => {
      active = false;
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [suggestionType, textInput, suggestionRetryCount]);

  // Updates local text input state and clears any active error messages
  const handleInputChange = (event) => {
    setTextInput(event.target.value);
    setError("");
  };

  // Adds a text item into the query array
  const handleAddItem = (event) => {
    if (event) event.preventDefault();
    if (textInput.trim() === "") return;

    setQuery((current) => [...current, textInput.trim()]);
    setTextInput("");
    setError("");
  };
  const handleSelectSuggestion = (suggestion) => {
    // Keep the full provider object so submitting a result preserves its ID and artist/platform details.
    setQuery((current) => [...current, suggestion]);
    setTextInput("");
  };
  // Removes a custom text item from the query array by its index
  const handleRemoveItem = (removeIndex) => {
    setQuery(query.filter((_, index) => index !== removeIndex));
  };

  // Scoped checkbox handler: manages selections independently per field ID
  const handleCheckboxChange = (fieldId, option, isChecked) => {
    if (fieldId === "ageRating" || fieldId === "favoriteGenres") {
      setIncludeAdultOnlyGames(false);
    }

    setSelectedCheckboxes((prev) => {
      const currentFieldSelections = prev[fieldId] || [];
      const clearOptions = ["Doesn't Matter", "Any"];

      if (clearOptions.includes(option)) {
        return {
          ...prev,
          [fieldId]: isChecked ? [option] : [],
        };
      }

      const specificSelections = currentFieldSelections.filter(
        (item) => !clearOptions.includes(item),
      );
      const updatedField = isChecked
        ? [...specificSelections, option]
        : specificSelections.filter((item) => item !== option);

      return { ...prev, [fieldId]: updatedField };
    });
    setError("");
  };

  // Validates form completeness and navigates to the results page with state data
  const handleNavigation = (event) => {
    event.preventDefault();

    if (!category) {
      setError("No option was selected yet");
      return;
    }

    if (!subcategory) {
      setError(category === "Books" ? "Please choose a book type" : "Form incompleted");
      return;
    }

    if (category === "Books") {
      if (!subfield) {
        setError("Please choose a book search type");
        return;
      }
      const enteredItems = [...query, ...(textInput.trim() ? [textInput.trim()] : [])];
      const genres = subfield === "genres" ? selectedCheckboxes.bookGenres || [] : [];
      const authors = subfield === "authors" ? [...(selectedCheckboxes.bookAuthors || []), ...enteredItems] : [];
      const series = subfield === "similar" ? selectedCheckboxes.bookSeries || [] : [];
      const titles = subfield === "similar" ? enteredItems : [];
      if (!genres.length && !authors.length && !series.length && !titles.length) {
        setError(
          subfield === "genres"
            ? "Please choose a genre"
            : subfield === "authors"
              ? "Please choose or enter an author"
              : "Please choose a series or enter a favorite title",
        );
        return;
      }
      navigate("/results", {
        state: { category, bookType: subcategory, genres, authors, series, query: titles },
      });
      return;
    }

    const activeFieldList = selectedSubCategoryData?.fields || [];
    const hasCheckboxes = activeFieldList.some(
      (field) => field.type === "checkbox",
    );
    const hasRadioButtons = activeFieldList.some(
      (field) => field.type === "radio",
    );

    // Flatten all checkbox values across all field IDs to check if anything was selected
    const totalCheckboxSelections = Object.values(selectedCheckboxes).flat().length;
    if (hasCheckboxes && totalCheckboxSelections === 0) {
      setError("Please select at least one option");
      return;
    }

    if (hasRadioButtons && !subfield) {
      setError("Please select one of the options");
      return;
    }

    if (
      (subfield === "Similar Artists" || subfield === "Similar Albums" || subfield === "Similar Title") &&
      query.length === 0
    ) {
      setError("Please list one or more options");
      return;
    }

    if (subfield === "Something New" && totalCheckboxSelections === 0) {
      setError("Form incompleted");
      return;
    }

    setError("");
    
    // Package structured form data and pass it through React Router state to the results page
    navigate("/results", {
      state: {
        category,
        subcategory,
        subfield,
        query,
        none: selectedCheckboxes.genreTitles || [], // Genre tags passed for filtering/API calls
        lengths: selectedCheckboxes.length || [],   // Album length constraints passed for filtering
        // Pass the game form fields under the names the game results fetcher expects.
        genres: selectedCheckboxes.favoriteGenres || [],
        platforms: (selectedCheckboxes.preferrableConsole?.length
          ? selectedCheckboxes.preferrableConsole
          : selectedCheckboxes.consoleTitles || []),
        developers: selectedCheckboxes.preferrableDevelopers || [],
        ageRatings: selectedCheckboxes.ageRating || [],
        includeAdultOnlyGames:
          showAdultOnlyOption && includeAdultOnlyGames,
      },
    });
  };

  return (
    <div className="formPage">
      <header className="formPageHeader">
        <p className="formEyebrow">WE GOT RABBIT HOLES TO DIG</p>
        <h2 className="f-title">Show Me...</h2>
        <p className="formIntro">
          What are you in the feels for today?
        </p>
      </header>

      <div className="form-container">
        {/* 1. Main Category Selection (e.g., Music, Games) */}
        <div className="mainCategorySelection">
          {FORM_OPTIONS.map((option) => (
            <label key={option.value}>
              <input
                type="radio"
                name="mainCategory"
                value={option.value}
                checked={category === option.value}
                onChange={(e) => {
                  // Reset downstream selections whenever the main category changes
                  setCategory(e.target.value);
                  setSubCategory("");
                  setSubField("");
                  setQuery([]);
                  setTextInput("");
                  setSelectedCheckboxes({});
                  setIncludeAdultOnlyGames(false);
                  setError("");
                }}
              />
              {option.label}
            </label>
          ))}
        </div>

        {/* 2. Subcategories Selection (e.g., Genres, Albums, Artists) */}
        {selectedCategoryData && category !== "Books" && (
          <div className="subCategorySelection">
            {selectedCategoryData.subOptions.map((subOption) => (
              <div key={subOption.value} className="formSubCategory">
                <label>
                  <input
                    type="radio"
                    name="subCategory"
                    value={subOption.value}
                    checked={subcategory === subOption.value}
                    onChange={(e) => {
                      // Reset child choices when subcategory changes
                      setSubCategory(e.target.value);
                      setSubField("");
                      setQuery([]);
                      setTextInput("");
                      setSelectedCheckboxes({});
                      setIncludeAdultOnlyGames(false);
                      setError("");
                    }}
                  />
                  {subOption.label}
                </label>
              </div>
            ))}
          </div>
        )}

        {category === "Books" && (
          <>
            <p>{selectedCategoryData.subcategoryQuestion}</p>
            <div className="subCategorySelection">
              {selectedCategoryData.subOptions.map((option) => (
                <label key={option.value}>
                  <input
                    type="radio"
                    name="bookType"
                    value={option.value}
                    checked={subcategory === option.value}
                    onChange={() => {
                      setSubCategory(option.value);
                      setSubField("");
                      setSelectedCheckboxes({});
                      setQuery([]);
                      setTextInput("");
                      setError("");
                    }}
                  />
                  {option.label}
                </label>
              ))}
            </div>
            {selectedSubCategoryData?.fields.map((field) => (
              <React.Fragment key={field.id}>
                <p>{field.label}</p>
                <div className="subCategorySelection">
                  {field.options.map((option) => (
                    <label key={option.value}>
                      <input
                        type="radio"
                        name={field.id}
                        value={option.value}
                        checked={subfield === option.value}
                        onChange={() => {
                          setSubField(option.value);
                          setSelectedCheckboxes({});
                          setQuery([]);
                          setTextInput("");
                          setError("");
                        }}
                      />
                      {option.label}
                    </label>
                  ))}
                </div>
              </React.Fragment>
            ))}
            {selectedSubFieldData && (
              <div className="fieldSelection">
                {selectedSubFieldData.map((field) => (
                  <div className="formField" key={field.id}>
                    <p id={`${field.id}-label`}>{field.label}</p>
                    {field.type === "checkbox" && (
                      <div role="group" aria-labelledby={`${field.id}-label`}>
                        {field.options.map((option) => (
                          <label key={option}>
                            <input
                              type="checkbox"
                              checked={(selectedCheckboxes[field.id] || []).includes(option)}
                              onChange={(event) => handleCheckboxChange(field.id, option, event.target.checked)}
                            />
                            {option}
                          </label>
                        ))}
                      </div>
                    )}
                    {field.type === "text" && (
                      <>
                        <div className="textInputField">
                          <div className="suggestionInputContainer">
                            <input
                              type="text"
                              aria-labelledby={`${field.id}-label`}
                              value={textInput}
                              onChange={handleInputChange}
                              autoComplete="off"
                              aria-autocomplete="list"
                              aria-expanded={Boolean(currentSuggestionState && textInput.trim().length >= 2)}
                              onKeyDown={(event) => {
                                if (event.key === "Enter") handleAddItem(event);
                              }}
                              placeholder={field.placeholder}
                            />
                            <SuggestionList
                              suggestionType={suggestionType}
                              textInput={textInput}
                              state={currentSuggestionState}
                              category={category}
                              onRetry={() => setSuggestionRetryCount((count) => count + 1)}
                              onSelect={handleSelectSuggestion}
                            />
                          </div>
                          <button
                            className="add-button"
                            type="button"
                            aria-label={field.addLabel}
                            onClick={handleAddItem}
                          >✓</button>
                        </div>
                        {field.note && <small>{field.note}</small>}
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {/* 3. Primary Field Choices (Checkboxes or Radio options) */}
        {category !== "Books" && selectedSubCategoryData && (
          <div className="fieldSelection">
            {selectedSubCategoryData.fields.map((field) => (
              <div key={field.id} className="formField">
                <p>{field.label}</p>

                {field.type === "checkbox" && (
                  <div>
                    {field.options.map((option) => (
                      <label key={option}>
                        <input
                          type="checkbox"
                          id={field.id}
                          name={field.id}
                          value={option}
                          checked={(selectedCheckboxes[field.id] || []).includes(option)}
                          onChange={(event) =>
                            handleCheckboxChange(
                              field.id,
                              option,
                              event.target.checked,
                            )
                          }
                        />
                        {option}
                      </label>
                    ))}
                  </div>
                )}
                {field.type === "radio" && (
                  <div>
                    {field.options.map((option) => (
                      <label key={option}>
                        <input
                          type="radio"
                          id={field.id}
                          name={field.id}
                          value={option}
                          checked={subfield === option}
                          onChange={(e) => {
                            setSubField(e.target.value);
                            setIncludeAdultOnlyGames(false);
                            setError("");
                          }}
                        />
                        {option}
                      </label>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* 4. Nested Subfields (e.g., Track Length selectors or Text input bars) */}
        {category !== "Books" && selectedSubFieldData && (
          <div className="subFieldSelection">
            {selectedSubFieldData.map((subfieldItem) => (
              <div key={subfieldItem.id} className="formField">
                <p id={`${subfieldItem.id}-label`}>{subfieldItem.label}</p>

                {subfieldItem.type === "checkbox" && (
                  <div
                    role="group"
                    aria-labelledby={`${subfieldItem.id}-label`}
                  >
                    {subfieldItem.options.map((option) => (
                      <label key={option}>
                        <input
                          type="checkbox"
                          id={subfieldItem.id}
                          name={subfieldItem.id}
                          value={option}
                          checked={(selectedCheckboxes[subfieldItem.id] || []).includes(option)}
                          onChange={(event) =>
                            handleCheckboxChange(
                              subfieldItem.id,
                              option,
                              event.target.checked,
                            )
                          }
                        />
                        {option}
                      </label>
                    ))}
                  </div>
                )}

                {subfieldItem.type === "text" && (
                  <div className="textInputField">
                    <div className="suggestionInputContainer">
                      {/* Keep autocomplete suggestions tied to the active query and provider. */}
                      <input
                        type="text"
                        id={subfieldItem.id}
                        name={subfieldItem.id}
                        aria-labelledby={`${subfieldItem.id}-label`}
                        value={textInput}
                        onChange={handleInputChange}
                        placeholder={subfieldItem.label}
                        autoComplete="off"
                        aria-autocomplete={suggestionType ? "list" : undefined}
                        aria-expanded={
                          suggestionType &&
                          textInput.trim().length >= 2 &&
                          (currentSuggestionState?.loading ||
                            currentSuggestionState?.items.length > 0 ||
                            currentSuggestionState?.searched)
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            handleAddItem(e);
                          }
                        }}
                      />
                      <SuggestionList
                        suggestionType={suggestionType}
                        textInput={textInput}
                        state={currentSuggestionState}
                        category={category}
                        onRetry={() => setSuggestionRetryCount((count) => count + 1)}
                        onSelect={handleSelectSuggestion}
                      />
                    </div>
                    <button className="add-button" type="button" onClick={handleAddItem}>
                      ✓
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {showAdultOnlyOption && (
          <div className="adultOnlyOption">
            <label>
              <input
                type="checkbox"
                checked={includeAdultOnlyGames}
                onChange={(event) =>
                  setIncludeAdultOnlyGames(event.target.checked)
                }
              />
              Include Adult Only Games?
            </label>
            <p>
              Off by default. Turn this on to include games with an Adults Only
              rating.
            </p>
          </div>
        )}

        {/* Error message display banner */}
        {error && (
          <p className="errorMessage">
            {error}
            <ErrorMaintenanceNote />
          </p>
        )}
      </div>

      {/* Submitted Text Items List (Chips/Tags preview) */}
      {query.length > 0 && (
        <div className="submittedItems">
          <h3>{category === "Books" && subfield === "authors" ? "Authors" : "Similar to..."}</h3>
          <ul>
            {query.map((item, index) => (
              <li key={index} className="submittedItem">
                <span>
                  {typeof item === "string" ? item : item.title || item.name}
                  {typeof item === "object" &&
                    (item.artist || item.subtitle) &&
                    ` — ${item.artist || item.subtitle}`}
                </span>
                <button
                  type="button"
                  className="removeItemButton"
                  onClick={() => handleRemoveItem(index)}
                >
                  X
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      
      {/* Navigation Buttons */}
      <Link className="homebtn" to="/">
        {"<-"} Back to Home
      </Link>
      <button className="submit" onClick={handleNavigation}>
        What You About to Get? {"->"}
      </button>
    </div>
  );
}