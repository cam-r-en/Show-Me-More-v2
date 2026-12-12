import { cachedPublicResponse } from "../../catalogCache.js";
import { createRequestQueue, fetchWithTimeout } from "../../requestQueue.js";

const queueAppleRequest = createRequestQueue({ maxConcurrent: 2, intervalMs: 1000 });
const inFlight = new Map();
const REFUSAL_COOLDOWN_MS = 30000;
let refusedUntil = 0;
let refusalStatus = 0;

function abortError() {
  return new DOMException("Request cancelled.", "AbortError");
}

// Share the underlying request while allowing each caller to cancel independently.
export function fetchAppleCatalog(url, signal) {
  if (signal?.aborted) return Promise.reject(abortError());

  let entry = inFlight.get(url);
  if (!entry) {
    const controller = new AbortController();
    entry = { controller, subscribers: 0 };
    const currentEntry = entry;
    entry.promise = cachedPublicResponse(
      url,
      () => queueAppleRequest(async () => {
        if (Date.now() < refusedUntil) {
          throw new Error(`iTunes request failed: ${refusalStatus} (temporarily paused after a refusal)`);
        }
        const response = await fetchWithTimeout(url, { signal: controller.signal });
        if (response.status === 403 || response.status === 429) {
          refusalStatus = response.status;
          refusedUntil = Date.now() + REFUSAL_COOLDOWN_MS;
        }
        return response;
      }, controller.signal),
      controller.signal,
    ).finally(() => {
      if (inFlight.get(url) === currentEntry) inFlight.delete(url);
    });
    inFlight.set(url, entry);
  }

  entry.subscribers += 1;
  return new Promise((resolve, reject) => {
    let finished = false;
    const finish = () => {
      if (finished) return false;
      finished = true;
      signal?.removeEventListener("abort", cancel);
      entry.subscribers -= 1;
      return true;
    };
    const cancel = () => {
      if (!finish()) return;
      if (entry.subscribers === 0) {
        if (inFlight.get(url) === entry) inFlight.delete(url);
        entry.controller.abort();
      }
      reject(abortError());
    };
    signal?.addEventListener("abort", cancel, { once: true });
    entry.promise.then(
      (response) => {
        if (finish()) resolve(response.clone());
      },
      (error) => {
        if (finish()) reject(error);
      },
    );
    if (signal?.aborted) cancel();
  });
}
