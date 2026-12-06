const GAME_FIELDS = [
  "name", "slug", "url", "cover.image_id", "summary", "first_release_date",
  "genres.name", "genres.slug", "themes.name", "themes.slug",
  "keywords.name", "keywords.slug", "platforms.name",
  "age_ratings.organization.name", "age_ratings.rating_category.rating",
  "involved_companies.company.name", "involved_companies.developer",
  "total_rating", "total_rating_count", "collections", "similar_games",
].join(",");

const GENRES = {
  action: ["themes", 1, "Action"],
  adventure: ["genres", 31, "Adventure"],
  fighting: ["genres", 4, "Fighting"],
  shooter: ["genres", 5, "Shooter"],
  platformer: ["genres", 8, "Platformer"],
  puzzle: ["genres", 9, "Puzzle"],
  racing: ["genres", 10, "Racing"],
  "role-playing-games-rpg": ["genres", 12, "RPG"],
  rpg: ["genres", 12, "RPG"],
  simulation: ["genres", 13, "Simulation"],
  sports: ["genres", 14, "Sports"],
  strategy: ["genres", 15, "Strategy"],
  indie: ["genres", 32, "Indie"],
  casual: ["keywords", 101, "Casual"],
  "point-and-click": ["genres", 2, "Point-and-click"],
  music: ["genres", 7, "Music"],
  "real-time-strategy-rts": ["genres", 11, "Real Time Strategy"],
  "turn-based-strategy-tbs": ["genres", 16, "Turn-based strategy"],
  tactical: ["genres", 24, "Tactical"],
  "hack-and-slash-beat-em-up": ["genres", 25, "Hack and slash"],
  "quiz-trivia": ["genres", 26, "Quiz/Trivia"],
  pinball: ["genres", 30, "Pinball"],
  arcade: ["genres", 33, "Arcade"],
  "visual-novel": ["genres", 34, "Visual Novel"],
  "card-and-board-game": ["genres", 35, "Card & Board Game"],
  moba: ["genres", 36, "MOBA"],
};

const ESRB = {
  everyone: [3, "Everyone"],
  "everyone-10-plus": [4, "Everyone 10+"],
  teen: [5, "Teen"],
  mature: [6, "Mature"],
  "adults-only": [7, "Adults Only"],
};
const ESRB_CODES = {
  E: "everyone",
  "E10+": "everyone-10-plus",
  T: "teen",
  M: "mature",
  AO: "adults-only",
};
const GAME_TYPES = "0,4,8,9,10,11,12";

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      ...headers,
    },
  });
}

function numberList(value) {
  if (!value || !/^\d+(,\d+)*$/.test(value) || value.length > 300) {
    throw new Error("Invalid numeric filter.");
  }
  return value;
}

function quote(value) {
  if (!value || value.length > 120 || [...value].some((char) => char.charCodeAt(0) < 32)) {
    throw new Error("Invalid search text.");
  }
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function formatGame(game) {
  const rating = game.age_ratings?.find((entry) => entry.organization?.name === "ESRB");
  const esrbSlug = ESRB_CODES[rating?.rating_category?.rating];
  const genreSlugs = {
    platform: "platformer",
    simulator: "simulation",
    sport: "sports",
    "role-playing-rpg": "role-playing-games-rpg",
  };
  const genres = (game.genres || []).map((genre) => ({
    ...genre,
    slug: genreSlugs[genre.slug] || genre.slug,
  }));
  if (game.themes?.some((theme) => theme.id === 1)) {
    genres.push({ id: 100001, name: "Action", slug: "action" });
  }
  return {
    id: game.id,
    name: game.name,
    slug: game.slug,
    url: game.url,
    background_image: game.cover?.image_id
      ? `https://images.igdb.com/igdb/image/upload/t_cover_big/${game.cover.image_id}.jpg`
      : null,
    description_raw: game.summary || null,
    released: game.first_release_date
      ? new Date(game.first_release_date * 1000).toISOString().slice(0, 10)
      : null,
    rating: game.total_rating ? Math.round(game.total_rating / 2) / 10 : null,
    rating_count: game.total_rating_count || 0,
    similar_games: game.similar_games || [],
    genres,
    tags: [...(game.keywords || []), ...(game.themes || [])
      .filter((theme) => theme.id === 42)
      .map((theme) => ({ ...theme, category: "theme" }))],
    platforms: (game.platforms || []).map((platform) => ({ platform })),
    developers: (game.involved_companies || [])
      .filter((entry) => entry.developer && entry.company?.name)
      .map((entry) => entry.company),
    esrb_rating: esrbSlug ? { slug: esrbSlug, name: ESRB[esrbSlug][1] } : null,
  };
}

function gameQuery(params) {
  const pageSize = Number(params.get("page_size") || 30);
  const page = Number(params.get("page") || 1);
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 40 ||
      !Number.isInteger(page) || page < 1 || page > 250) {
    throw new Error("Invalid page.");
  }
  const conditions = [`game_type = (${GAME_TYPES})`, "version_parent = null"];
  if (params.has("ids")) conditions.push(`id = (${numberList(params.get("ids"))})`);
  if (params.has("platforms")) conditions.push(`platforms = (${numberList(params.get("platforms"))})`);
  if (params.has("developers")) conditions.push(`involved_companies.company = (${numberList(params.get("developers"))})`);
  if (params.has("publishers")) conditions.push(`involved_companies.company = (${numberList(params.get("publishers"))})`);
  if (params.has("tags")) conditions.push(`keywords = (${numberList(params.get("tags"))})`);
  if (params.has("genres")) {
    const genre = GENRES[params.get("genres")];
    if (!genre) throw new Error("Unknown genre.");
    conditions.push(`${genre[0]} = (${genre[1]})`);
  }
  if (params.has("esrb_rating")) {
    const ratings = params.get("esrb_rating").split(",").map((slug) => ESRB[slug]?.[0]);
    if (ratings.some((rating) => !rating)) throw new Error("Unknown age rating.");
    conditions.push(`age_ratings.rating_category = (${ratings.join(",")})`);
  }
  if (params.has("dates")) {
    const dates = params.get("dates").split(",");
    if (dates.length !== 2 || dates.some((date) => !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)))) {
      throw new Error("Invalid date range.");
    }
    conditions.push(`first_release_date >= ${Math.floor(Date.parse(dates[0]) / 1000)}`);
    conditions.push(`first_release_date <= ${Math.floor(Date.parse(dates[1]) / 1000) + 86399}`);
  }
  const search = params.get("search");
  const body = [
    search ? `search ${quote(search)};` : "",
    `fields ${GAME_FIELDS};`,
    `where ${conditions.join(" & ")};`,
    search ? "" : "sort total_rating_count desc;",
    `limit ${pageSize + 1};`,
    `offset ${(page - 1) * pageSize};`,
  ].join(" ");
  return { body, page, pageSize };
}

async function igdb(env, endpoint, body) {
  const id = env.IGDB_GATE.idFromName("catalog");
  const response = await env.IGDB_GATE.get(id).fetch("https://internal.invalid/", {
    method: "POST",
    body: JSON.stringify({ endpoint, body }),
  });
  if (!response.ok) {
    throw Object.assign(new Error("IGDB request failed."), { status: response.status });
  }
  const data = await response.json();
  if (!Array.isArray(data)) throw new Error("IGDB returned an invalid response.");
  return data;
}

async function route(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const params = url.searchParams;
  if (path === "/games") {
    const { body, page, pageSize } = gameQuery(params);
    const games = await igdb(env, "games", body);
    const hasMore = games.length > pageSize && page < 250;
    if (hasMore) {
      url.searchParams.set("page", String(page + 1));
    }
    return { results: games.slice(0, pageSize).map(formatGame), next: hasMore ? url.href : null };
  }
  if (path === "/developers" || path === "/publishers") {
    const search = quote(params.get("search"));
    const companies = await igdb(env, "companies", `fields name; where name ~ ${search}*; sort name asc; limit 100;`);
    return { results: companies, next: null };
  }
  const genreMatch = path.match(/^\/genres\/([a-z0-9-]+)$/);
  if (genreMatch) {
    const genre = GENRES[genreMatch[1]];
    if (!genre) throw Object.assign(new Error("Unknown genre."), { status: 404 });
    return { id: genre[1], slug: genreMatch[1], name: genre[2] };
  }
  const platformMatch = path.match(/^\/platforms\/(\d+)$/);
  if (platformMatch) {
    const platforms = await igdb(env, "platforms", `fields name,slug,summary; where id = ${platformMatch[1]}; limit 1;`);
    if (!platforms.length) throw Object.assign(new Error("Platform not found."), { status: 404 });
    return { ...platforms[0], description: platforms[0].summary || null };
  }
  const gameMatch = path.match(/^\/games\/([a-zA-Z0-9-]+)(\/game-series)?$/);
  if (gameMatch) {
    const key = gameMatch[1];
    const condition = /^\d+$/.test(key) ? `id = ${key}` : `slug = ${quote(key)}`;
    const games = await igdb(env, "games", `fields ${GAME_FIELDS}; where ${condition}; limit 1;`);
    if (!games.length) throw Object.assign(new Error("Game not found."), { status: 404 });
    if (!gameMatch[2]) return formatGame(games[0]);
    const collections = games[0].collections || [];
    if (!collections.length) return { results: [], next: null };
    const related = await igdb(env, "games", `fields ${GAME_FIELDS}; where collections = (${numberList(collections.join(","))}) & game_type = (${GAME_TYPES}); sort total_rating_count desc; limit 40;`);
    return { results: related.map(formatGame), next: null };
  }
  throw Object.assign(new Error("Unknown game endpoint."), { status: 404 });
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, OPTIONS",
      } });
    }
    if (request.method !== "GET") return json({ error: "Method not allowed." }, 405);
    if (request.url.length > 2048) return json({ error: "Request URL too long." }, 414);
    const cache = caches.default;
    const cached = await cache.match(request);
    if (cached) return cached;
    try {
      const data = await route(request, env);
      const response = json(data, 200, { "Cache-Control": "public, max-age=86400" });
      ctx.waitUntil(cache.put(request, response.clone()));
      return response;
    } catch (error) {
      const status = error.status || (error.message.startsWith("Invalid") || error.message.startsWith("Unknown") ? 400 : 502);
      console.error("IGDB request failed:", error.message);
      return json({ error: status === 502 ? "IGDB is unavailable." : error.message }, status);
    }
  },
};

export class IgdbGate {
  constructor(state, env) {
    this.env = env;
    this.tail = Promise.resolve();
    this.pending = 0;
    this.nextStart = 0;
    this.token = null;
    this.tokenExpiresAt = 0;
  }

  async fetch(request) {
    if (this.pending >= 60) return json({ error: "IGDB request queue is full." }, 429);
    this.pending += 1;
    const task = this.tail.then(async () => {
      const { endpoint, body } = await request.json();
      const delay = Math.max(0, this.nextStart - Date.now());
      if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
      if (!this.token || Date.now() >= this.tokenExpiresAt) {
        if (!this.env.IGDB_CLIENT_ID || !this.env.IGDB_CLIENT_SECRET) {
          return json({ error: "IGDB credentials are not configured." }, 503);
        }
        const tokenResponse = await fetch("https://id.twitch.tv/oauth2/token", {
          method: "POST",
          body: new URLSearchParams({
            client_id: this.env.IGDB_CLIENT_ID,
            client_secret: this.env.IGDB_CLIENT_SECRET,
            grant_type: "client_credentials",
          }),
        });
        if (!tokenResponse.ok) return json({ error: "IGDB authentication failed." }, 502);
        const token = await tokenResponse.json();
        this.token = token.access_token;
        this.tokenExpiresAt = Date.now() + Math.max(0, token.expires_in - 60) * 1000;
      }
      this.nextStart = Date.now() + 300;
      const response = await fetch(`https://api.igdb.com/v4/${endpoint}`, {
        method: "POST",
        headers: {
          "Client-ID": this.env.IGDB_CLIENT_ID,
          Authorization: `Bearer ${this.token}`,
          "Content-Type": "text/plain",
        },
        body,
      });
      if (response.status === 401) {
        this.token = null;
        this.tokenExpiresAt = 0;
      }
      if (!response.ok) return json({ error: "IGDB request failed." }, response.status);
      return new Response(response.body, { status: 200, headers: { "Content-Type": "application/json" } });
    });
    this.tail = task.then(() => undefined, () => undefined);
    try {
      return await task;
    } finally {
      this.pending -= 1;
    }
  }
}

export { formatGame, gameQuery };
