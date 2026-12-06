import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "../music/MusicProviderLink.css";
import "./BookProviderLink.css";

const providers = [
  { name: "Open Library", detail: "Read or borrow when available", url: (query) => `https://openlibrary.org/search?q=${encodeURIComponent(query)}` },
  { name: "OverDrive / Libby", detail: "Borrow through a participating library", url: (query) => `https://www.overdrive.com/search?q=${encodeURIComponent(query)}` },
  { name: "Project Gutenberg", detail: "Free public-domain books", url: (query) => `https://www.gutenberg.org/ebooks/search/?query=${encodeURIComponent(query)}` },
  { name: "Google Books", detail: "Preview or find purchasing options", url: (query) => `https://books.google.com/books?q=${encodeURIComponent(query)}` },
  { name: "Bookshop.org", detail: "Buy from independent bookstores", url: (query) => `https://bookshop.org/search?keywords=${encodeURIComponent(query)}` },
];
const mangaProvider = {
  name: "VIZ",
  detail: "Read chapters or buy manga where available",
  url: (title) => `https://www.viz.com/search?search=${encodeURIComponent(title)}`,
};

export default function BookProviderLink({ item }) {
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef(null);
  const dialogRef = useRef(null);
  const titleId = useId();
  const title = item.name || item.title;
  const author = item.author || item.bookAuthors?.map((entry) => entry.name).filter(Boolean).join(", ");
  const query = [title, author].filter(Boolean).join(" ");

  useEffect(() => {
    if (!isOpen) return undefined;
    const dialog = dialogRef.current;
    dialog.querySelector("button")?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setIsOpen(false);
        triggerRef.current?.focus();
      } else if (event.key === "Tab") {
        const options = dialog.querySelectorAll("button, a[href]");
        const first = options[0];
        const last = options[options.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

  const close = () => {
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <>
      <button ref={triggerRef} type="button" className="modal-external-btn book-provider-trigger"
        aria-haspopup="dialog" aria-expanded={isOpen} onClick={() => setIsOpen(true)}>
        Find a Book ↗
      </button>
      {isOpen && createPortal(
        <div className="music-provider-overlay" onClick={(event) => { event.stopPropagation(); close(); }}>
          <section ref={dialogRef} className="music-provider-dialog book-provider-dialog" role="dialog"
            aria-modal="true" aria-labelledby={titleId} onClick={(event) => event.stopPropagation()}>
            <button type="button" className="music-provider-close" aria-label="Close book service choices" onClick={close}>×</button>
            <p className="music-provider-eyebrow">READ YOUR WAY</p>
            <h2 className="music-provider-title" id={titleId}>{title}</h2>
            <p className="music-provider-prompt">Search for this title on a book service. Availability, price, and region vary.</p>
            <div className="music-provider-options">
              {(item.bookType === "manga" ? [mangaProvider, ...providers] : providers).map((provider) => (
                <a key={provider.name} className="music-provider-option book-provider-option"
                  href={provider.url(provider === mangaProvider ? title : query)} target="_blank" rel="noopener noreferrer" onClick={close}>
                  <span><strong>{provider.name}</strong><small>{provider.detail}</small></span>
                </a>
              ))}
            </div>
          </section>
        </div>,
        document.body,
      )}
    </>
  );
}
