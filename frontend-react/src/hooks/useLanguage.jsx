import { createContext, useContext, useState, useCallback, useMemo, useEffect } from "react";
import { translate } from "../i18n/translations";
import { DEFAULT_LANGUAGE, isLanguage } from "../i18n/languages";

const LanguageContext = createContext(null);

function getInitialLang() {
  try {
    const saved = localStorage.getItem("govguide-lang");
    if (isLanguage(saved)) return saved;
  } catch {}
  return DEFAULT_LANGUAGE;
}

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(getInitialLang);

  const setLang = useCallback((newLang) => {
    setLangState(newLang);
    try {
      localStorage.setItem("govguide-lang", newLang);
    } catch {}
  }, []);

  // Also on first load, so a saved Hindi choice is announced to screen readers and search engines.
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const t = useCallback((key) => translate(lang, key), [lang]);

  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t]);

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    return {
      lang: "en",
      setLang: () => {},
      t: (key) => translate("en", key),
    };
  }
  return ctx;
}
