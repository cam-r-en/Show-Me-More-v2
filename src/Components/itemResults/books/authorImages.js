// Verify author portraits before using them in identity-choice cards.
function hasAuthorImage(author, signal) {
  if (signal?.aborted) return Promise.reject(new DOMException("Request cancelled.", "AbortError"));
  const url = author.imageUrl;
  if (!url || /\/(?:default|placeholder)(?:[-_.][^/]*)?(?:[?#].*)?$/i.test(url)) {
    return Promise.resolve(false);
  }

  return new Promise((resolve, reject) => {
    const image = new Image();
    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
      image.onload = null;
      image.onerror = null;
    };
    const cancel = () => {
      cleanup();
      image.removeAttribute("src");
      reject(new DOMException("Request cancelled.", "AbortError"));
    };
    const timer = setTimeout(() => {
      cleanup();
      image.removeAttribute("src");
      reject(new Error("Author photo verification timed out."));
    }, 15000);
    signal?.addEventListener("abort", cancel, { once: true });
    image.onload = () => {
      cleanup();
      resolve(image.naturalWidth > 1 && image.naturalHeight > 1);
    };
    image.onerror = () => {
      cleanup();
      console.warn(`Couldn't load author photo for ${author.name}.`);
      resolve(false);
    };
    image.src = url;
  });
}

export async function authorsWithImages(authors, { signal, limit = 6 } = {}) {
  if (signal?.aborted) throw new DOMException("Request cancelled.", "AbortError");
  const checks = await Promise.all(authors.map((author) => hasAuthorImage(author, signal)));
  return authors.filter((_, index) => checks[index]).slice(0, limit);
}
