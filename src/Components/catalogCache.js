const PREFIX = "smm:catalog:v1:";
const TTL_MS = 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 200;
const MAX_ENTRY_SIZE = 200000;
const MAX_TOTAL_SIZE = 1.5 * 1024 * 1024;
let warned = false;

function warn(error) {
  if (!warned) {
    console.warn("Catalog cache is unavailable; requests may be repeated:", error);
    warned = true;
  }
}

function checkAborted(signal) {
  if (signal?.aborted) throw new DOMException("Request cancelled.", "AbortError");
}

export async function cachedCatalogValue(key, load, { signal, validate } = {}) {
  checkAborted(signal);
  const storageKey = PREFIX + key;
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) {
      const entry = JSON.parse(saved);
      if (entry && typeof entry.savedAt === "number" &&
        entry.savedAt <= Date.now() && Date.now() - entry.savedAt < TTL_MS &&
        (!validate || validate(entry.value))) {
        return entry.value;
      }
      localStorage.removeItem(storageKey);
    }
  } catch (error) {
    warn(error);
  }

  const value = await load();
  checkAborted(signal);
  if (validate && !validate(value)) return value;
  try {
    const entry = JSON.stringify({ savedAt: Date.now(), value });
    if (entry.length <= MAX_ENTRY_SIZE) {
      const entries = [];
      for (let i = 0; i < localStorage.length; i++) {
        const name = localStorage.key(i);
        if (name?.startsWith(PREFIX) && name !== storageKey) {
          const value = localStorage.getItem(name) || "";
          let savedAt = 0;
          try {
            savedAt = JSON.parse(value)?.savedAt || 0;
          } catch {
            // Corrupt entries are evicted before valid entries.
          }
          entries.push({ name, savedAt, size: name.length + value.length });
        }
      }
      entries.sort((a, b) => a.savedAt - b.savedAt);
      let total = entries.reduce((sum, item) => sum + item.size, storageKey.length + entry.length);
      while (entries.length >= MAX_ENTRIES || total > MAX_TOTAL_SIZE) {
        const oldest = entries.shift();
        if (!oldest) break;
        localStorage.removeItem(oldest.name);
        total -= oldest.size;
      }
      localStorage.setItem(storageKey, entry);
    }
  } catch (error) {
    warn(error);
  }
  return value;
}

export async function cachedCatalogResponse(url, load, { signal, validate } = {}) {
  checkAborted(signal);
  let response;
  const data = await cachedCatalogValue(`get:${url}`, async () => {
    response = await load();
    if (!response.ok) return null;
    try {
      const value = await response.clone().json();
      return validate(value) ? value : null;
    } catch (error) {
      console.warn("Catalog response could not be cached:", error);
      return null;
    }

  }, { signal, validate: (value) => value !== null && validate(value) });
  if (response) return response;
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

export function cachedPublicResponse(url, load, signal) {
  const parsed = new URL(url);
  return cachedCatalogResponse(url, load, {
    signal,
    validate: (data) => {
      if (!data || typeof data !== "object" || Array.isArray(data) || data.error || data.errors) return false;
      if (parsed.hostname === "itunes.apple.com") {
        return parsed.pathname.includes("/rss/")
          ? Array.isArray(data.feed?.entry)
          : Array.isArray(data.results) && typeof data.resultCount === "number";
      }
      if (parsed.hostname === "en.wikipedia.org") {
        return parsed.pathname === "/w/api.php"
          ? Array.isArray(data.query?.search)
          : typeof data.type === "string" && typeof data.title === "string";
      }
      if (parsed.hostname === "commons.wikimedia.org") return !!data.query?.pages;
      if (parsed.hostname === "api.spotify.com") {
        if (parsed.pathname === "/v1/search") {
          return ["artists", "albums", "tracks"].some((type) => Array.isArray(data[type]?.items));
        }
        return Array.isArray(data.items) || (typeof data.id === "string" && Array.isArray(data.genres));
      }
      return false;
    },
  });
}
