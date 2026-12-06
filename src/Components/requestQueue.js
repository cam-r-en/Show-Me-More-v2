export function createRequestQueue({ maxConcurrent, intervalMs }) {
  const pending = [];
  let active = 0;
  let nextStart = 0;
  let timer = null;

  function processQueue() {
    if (!pending.length || active >= maxConcurrent || timer) return;
    const delay = Math.max(0, nextStart - Date.now());
    if (delay) {
      timer = setTimeout(() => {
        timer = null;
        processQueue();
      }, delay);
      return;
    }

    const request = pending.shift();
    request.signal?.removeEventListener("abort", request.cancel);
    if (request.signal?.aborted) {
      request.reject(new DOMException("Request cancelled.", "AbortError"));
      processQueue();
      return;
    }
    active += 1;
    nextStart = Date.now() + intervalMs;
    Promise.resolve()
      .then(request.task)
      .then(request.resolve, request.reject)
      .finally(() => {
        active -= 1;
        processQueue();
      });
    processQueue();
  }

  return (task, signal) =>
    new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(new DOMException("Request cancelled.", "AbortError"));
        return;
      }
      const request = {
        task,
        signal,
        resolve,
        reject,
        cancel() {
          const index = pending.indexOf(request);
          if (index !== -1) {
            pending.splice(index, 1);
            reject(new DOMException("Request cancelled.", "AbortError"));
          }
        },
      };
      signal?.addEventListener("abort", request.cancel, { once: true });
      pending.push(request);
      processQueue();
    });
}

export async function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const signal = options.signal;
  const cancel = () => controller.abort();
  if (signal?.aborted) throw new DOMException("Request cancelled.", "AbortError");
  signal?.addEventListener("abort", cancel, { once: true });
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (error) {
    if (timedOut && !signal?.aborted) throw new Error("The catalog request timed out.");
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
  }
}
