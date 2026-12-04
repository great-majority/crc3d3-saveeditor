import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { catalogs, defaultLocale, translator } from "./index.js";

const LanguageContext = createContext(null);
const storageKey = "crc3d3-save-editor.language";

function initialLocale() {
  try {
    const saved = localStorage.getItem(storageKey);
    if (Object.hasOwn(catalogs, saved)) return saved;
  } catch { /* Storage can be unavailable for local files. */ }
  return defaultLocale;
}

export function LanguageProvider({ children }) {
  const [locale, setLocale] = useState(initialLocale);
  const t = useMemo(() => translator(locale), [locale]);
  useEffect(() => {
    document.documentElement.lang = locale;
    document.title = t("app.title");
    try { localStorage.setItem(storageKey, locale); } catch { /* The current session still works. */ }
  }, [locale, t]);
  return <LanguageContext.Provider value={{ locale, setLocale, t }}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  return useContext(LanguageContext);
}

export function LanguagePicker() {
  const { locale, setLocale, t } = useLanguage();
  return <select className="language-picker" aria-label={t("app.language")} value={locale}
    onChange={event => setLocale(event.target.value)}>
    {Object.entries(catalogs).map(([code, catalog]) =>
      <option key={code} value={code} lang={code}>{catalog.languageName}</option>)}
  </select>;
}
