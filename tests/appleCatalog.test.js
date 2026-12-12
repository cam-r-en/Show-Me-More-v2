import assert from "node:assert/strict";
import { test } from "node:test";
import { fetchAppleCatalog } from "../src/Components/fullCard/music/appleCatalog.js";

test("Apple requests share work, support cancellation, and pause after refusal", async () => {
  const entries = new Map();
  globalThis.localStorage = {
    get length() { return entries.size; },
    key(index) { return [...entries.keys()][index] ?? null; },
    getItem(key) { return entries.get(key) ?? null; },
    setItem(key, value) { entries.set(key, value); },
    removeItem(key) { entries.delete(key); },
  };
  const originalFetch = globalThis.fetch;
  const calls = [];
  let release;
  let markStarted;
  const started = new Promise((resolve) => { markStarted = resolve; });
  try {
    globalThis.fetch = async (url) => {
      calls.push(url);
      if (url.includes("shared")) {
        await new Promise((resolve) => {
          release = resolve;
          markStarted();
        });
        return Response.json({ resultCount: 1, results: [{ id: 1 }] });
      }
      if (url.includes("refused")) return new Response("", { status: 429 });
      throw new Error(`Unexpected request: ${url}`);
    };

    const sharedUrl = "https://itunes.apple.com/search?term=shared";
    const controller = new AbortController();
    const cancelled = fetchAppleCatalog(sharedUrl, controller.signal);
    const survivor = fetchAppleCatalog(sharedUrl);
    await started;
    controller.abort();
    await assert.rejects(cancelled, { name: "AbortError" });
    release();
    assert.deepEqual(await (await survivor).json(), {
      resultCount: 1, results: [{ id: 1 }],
    });
    assert.equal(calls.length, 1);
    assert.deepEqual(await (await fetchAppleCatalog(sharedUrl)).json(), {
      resultCount: 1, results: [{ id: 1 }],
    });
    assert.equal(calls.length, 1);

    const queuedController = new AbortController();
    const queued = fetchAppleCatalog(
      "https://itunes.apple.com/search?term=cancelled",
      queuedController.signal,
    );
    queuedController.abort();
    await assert.rejects(queued, { name: "AbortError" });

    const refused = await fetchAppleCatalog(
      "https://itunes.apple.com/search?term=refused",
    );
    assert.equal(refused.status, 429);
    await assert.rejects(
      fetchAppleCatalog("https://itunes.apple.com/search?term=paused"),
      /iTunes request failed: 429/,
    );
    assert.equal(calls.length, 2);
    assert.equal((await fetchAppleCatalog(sharedUrl)).status, 200);
  } finally {
    globalThis.fetch = originalFetch;
    delete globalThis.localStorage;
  }
});
