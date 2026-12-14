import { useEffect, useId, useRef, useState } from "react";
import { LANGUAGES } from "../i18n/languages";

// The header's language switch: the current language with a down arrow; a click lists every language the site has.
// Each language is written in its own script, so a visitor can find theirs without reading the current one.
export default function LanguageMenu({ lang, setLang, label, onPick }) {
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const button = useRef(null);
  const items = useRef([]);
  const listId = useId();
  const current = LANGUAGES.find((l) => l.code === lang) || LANGUAGES[0];

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!root.current?.contains(e.target)) setOpen(false); };
    const escape = (e) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape, true);
    const at = LANGUAGES.findIndex((l) => l.code === lang);
    items.current[Math.max(at, 0)]?.focus();
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape, true);
    };
  }, [open, lang]);

  function pick(code) {
    setLang(code);
    setOpen(false);
    button.current?.focus();
    onPick?.();
  }

  function moveFocus(e) {
    const list = items.current.filter(Boolean);
    const at = list.indexOf(document.activeElement);
    const go = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: list.length - 1 }[e.key];
    if (go === undefined) {
      if (e.key === "Tab") setOpen(false);
      return;
    }
    e.preventDefault();
    list[(go + list.length) % list.length]?.focus();
  }

  return (
    <div className={`lang-menu${open ? " is-open" : ""}`} ref={root}>
      <button
        ref={button}
        type="button"
        className="lang-menu__button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={`${label}: ${current.native}`}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !open) { e.preventDefault(); setOpen(true); }
        }}
      >
        <svg className="lang-menu__globe" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9.5" /><path d="M2.5 12h19M12 2.5c2.6 2.7 3.9 5.9 3.9 9.5s-1.3 6.8-3.9 9.5c-2.6-2.7-3.9-5.9-3.9-9.5s1.3-6.8 3.9-9.5z" />
        </svg>
        <span lang={current.code}>{current.native}</span>
        <svg className="lang-menu__chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      {open && (
        <ul id={listId} className="lang-menu__list" role="menu" aria-label={label} onKeyDown={moveFocus}>
          {LANGUAGES.map((l, i) => {
            const chosen = l.code === lang;
            return (
              <li role="none" key={l.code}>
                <button
                  ref={(el) => { items.current[i] = el; }}
                  type="button"
                  role="menuitemradio"
                  aria-checked={chosen}
                  tabIndex={-1}
                  className="lang-menu__item"
                  onClick={() => pick(l.code)}
                >
                  <span lang={l.code} className="lang-menu__native">{l.native}</span>
                  {l.english !== l.native && <>{" "}<span lang="en" className="lang-menu__english">{l.english}</span></>}
                  <svg className="lang-menu__tick" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    {chosen && <path d="M5 12.5l4.5 4.5L19 7.5" />}
                  </svg>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
