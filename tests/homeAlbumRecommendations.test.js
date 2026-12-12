import assert from "node:assert/strict";
import { test } from "node:test";
import { createServer } from "vite";

test("curated home albums retain their identity and get labeled genre alternatives", async () => {
  const saved = {
    fetch: globalThis.fetch,
    document: globalThis.document,
    window: globalThis.window,
    localStorage: globalThis.localStorage,
  };
  const storage = new Map();
  globalThis.localStorage = {
    get length() { return storage.size; },
    key(index) { return [...storage.keys()][index] ?? null; },
    getItem(key) { return storage.get(key) ?? null; },
    setItem(key, value) { storage.set(key, value); },
    removeItem(key) { storage.delete(key); },
  };
  globalThis.window = {};
  const deezerNames = [];
  globalThis.document = {
    createElement() { return { remove() {} }; },
    head: {
      appendChild(script) {
        const url = new URL(script.src);
        deezerNames.push(url.searchParams.get("q"));
        if (url.searchParams.get("q") === "Broken Artist") {
          queueMicrotask(() => globalThis.window[url.searchParams.get("callback")]({
            error: { code: 99, message: "provider unavailable" },
          }));
          return;
        }
        const data = url.pathname.endsWith("/related")
          ? [{ id: 2, name: "Another artist" }]
          : url.searchParams.get("q") === "Known Artist"
            ? [{ id: 1, name: "Known Artist" }]
            : [];
        queueMicrotask(() => globalThis.window[url.searchParams.get("callback")]({ data }));
      },
    },
  };

  const server = await createServer({
    configFile: false,
    envFile: false,
    logLevel: "error",
    server: { middlewareMode: true },
  });
  try {
    const { HOME_MUSIC_ALBUMS } = await server.ssrLoadModule("/src/Components/homeAPI.js");
    const { fetchMusicResults } = await server.ssrLoadModule(
      "/src/Components/itemResults/music/musicResults.js",
    );
    const selections = HOME_MUSIC_ALBUMS.map(({ artist, album }, index) => ({
      name: album,
      artist,
      type: "album",
      collectionId: String(1000 + index),
      primaryGenreName: "Hip-Hop/Rap",
      ...(album === "IGOR" ? { spotifyAlbumId: "spotify-igor" } : {}),
    }));
    globalThis.fetch = async (input) => {
      const url = new URL(String(input));
      if (url.hostname === "musicbrainz.org") {
        return Response.json({ "release-groups": [] });
      }
      if (url.hostname !== "itunes.apple.com") {
        throw new Error(`Unexpected provider: ${url.hostname}`);
      }
      if (url.pathname === "/lookup") {
        if (url.searchParams.get("id") === "777") {
          return Response.json({
            resultCount: 1,
            results: [{ wrapperType: "collection", collectionId: 1004, collectionName: "IGOR", artistName: "Tyler, The Creator", trackCount: 12, primaryGenreName: "Hip-Hop/Rap" }],
          });
        }
        if (url.searchParams.get("id") === "888") {
          return Response.json({
            resultCount: 2,
            results: [
              { wrapperType: "collection", collectionId: 9001, collectionName: "NoGenreMatches", artistName: "Fallback Artist", trackCount: 12 },
              { wrapperType: "collection", collectionId: 9002, collectionName: "Other release", artistName: "Fallback Artist", trackCount: 12 },
            ],
          });
        }
        if (url.searchParams.get("id") === "999") {
          return Response.json({
            resultCount: 1,
            results: [{ wrapperType: "collection", collectionId: 99, collectionName: "Another album", artistName: "Another artist", trackCount: 12, primaryGenreName: "Hip-Hop/Rap" }],
          });
        }
        const selected = selections.find((item) => item.collectionId === url.searchParams.get("id"));
        assert.ok(selected, "Expected an Apple album lookup");
        return Response.json({
          resultCount: 1,
          results: [{
            wrapperType: "track",
            trackName: "Example track",
            artistName: `${selected.artist} & Featured Person`,
          }],
        });
      }
      const term = url.searchParams.get("term");
      if (term === "Another artist") {
        return Response.json({ resultCount: 1, results: [{ artistId: 999, artistName: term }] });
      }
      if (term === "Fallback Artist") {
        return Response.json({ resultCount: 1, results: [{ artistId: 888, artistName: term }] });
      }
      if (term === "Tyler, The Creator") {
        return Response.json({ resultCount: 1, results: [{ artistId: 777, artistName: term }] });
      }
      if (term === "Missing Fallback Artist") {
        return Response.json({
          resultCount: 1,
          results: [{ wrapperType: "collection", collectionId: 9900, collectionName: "Missing", artistName: "Wrong artist", trackCount: 12 }],
        });
      }
      if (term === "Hip-Hop/Rap") {
        return Response.json({
          resultCount: 3,
          results: [
            { wrapperType: "collection", collectionId: 99, collectionName: "Another album", artistName: "Another artist", trackCount: 12, primaryGenreName: term },
            { wrapperType: "collection", collectionId: 98, collectionName: "Featured album", artistName: "Featured Person", trackCount: 12, primaryGenreName: term },
            { wrapperType: "collection", collectionId: 97, collectionName: "IGOR", artistName: "Tyler, The Creator", trackCount: 12, primaryGenreName: term },
          ],
        });
      }
      if (term === "IGOR") return new Response("", { status: 503 });
      return Response.json({ resultCount: 0, results: [] });
    };

    for (let index = 0; index < selections.length; index += 5) {
      const results = await fetchMusicResults({
        category: "Music",
        subcategory: "albums",
        subfield: "Similar Albums",
        query: selections.slice(index, index + 5),
        lengths: ["Doesn't Matter"],
      });
      assert.equal(results.length, 5);
      for (const group of results) {
        assert.ok(group.items.some((item) => item.name === "Another album"));
        assert.equal(group.recommendationLabel, "Other Hip-Hop/Rap albums");
        assert.match(group.sourceNote, /showing other Hip-Hop\/Rap albums instead/);
        assert.ok(!group.items.some((item) => item.artist === "Featured Person"));
      }
      const igor = results.find((group) => group.sourceItem.name === "IGOR");
      if (igor) {
        assert.equal(igor.sourceItem.artist, "Tyler, The Creator");
        assert.ok(!igor.items.some((item) => item.name === "IGOR"));
        assert.match(igor.sourceNote, /Same-title albums could not be loaded/);
      }
    }
    assert.ok(deezerNames.includes("Tyler, The Creator"));

    const [recoveredIgor] = await fetchMusicResults({
      category: "Music",
      subcategory: "albums",
      subfield: "Similar Albums",
      query: [{ name: "IGOR", artist: "Tyler, The Creator" }],
      lengths: ["Doesn't Matter"],
    });
    assert.equal(String(recoveredIgor.sourceItem.collectionId), "1004");
    assert.equal(recoveredIgor.sourceItem.artist, "Tyler, The Creator");
    assert.ok(recoveredIgor.items.length > 0);

    selections.push({
      name: "Known album",
      artist: "Known Artist",
      type: "album",
      collectionId: "9000",
      primaryGenreName: "Hip-Hop/Rap",
    });
    const [related] = await fetchMusicResults({
      category: "Music",
      subcategory: "albums",
      subfield: "Similar Albums",
      query: [selections.at(-1)],
      lengths: ["Doesn't Matter"],
    });
    assert.equal(related.recommendationLabel, "Results say...");
    assert.equal(related.items[0].name, "Another album");
    assert.equal(related.sourceNote, "");

    selections.push({
      name: "NoGenreMatches",
      artist: "Fallback Artist",
      type: "album",
      collectionId: "9001",
      primaryGenreName: "NoSuchGenre",
    });
    const [artistFallback] = await fetchMusicResults({
      category: "Music",
      subcategory: "albums",
      subfield: "Similar Albums",
      query: [selections.at(-1)],
      lengths: ["Doesn't Matter"],
    });
    assert.equal(artistFallback.recommendationLabel, "More albums by Fallback Artist");
    assert.deepEqual(artistFallback.items.map((item) => item.name), ["Other release"]);

    await assert.rejects(fetchMusicResults({
      category: "Music",
      subcategory: "albums",
      subfield: "Similar Albums",
      query: [{ name: "Missing", artist: "Fallback Artist" }],
      lengths: ["Doesn't Matter"],
    }), /could not find the album "Missing"/);

    selections.push({
      name: "Broken album",
      artist: "Broken Artist",
      type: "album",
      collectionId: "9003",
      primaryGenreName: "NoSuchGenre",
    });
    await assert.rejects(fetchMusicResults({
      category: "Music",
      subcategory: "albums",
      subfield: "Similar Albums",
      query: [selections.at(-1)],
      lengths: ["Doesn't Matter"],
    }), /Deezer API request failed: provider unavailable/);
  } finally {
    await server.close();
    Object.assign(globalThis, saved);
  }
});
