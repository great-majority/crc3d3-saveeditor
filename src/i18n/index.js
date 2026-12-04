import ja from "./ja.js";
import en from "./en.js";

export const catalogs = { ja, en };
export const defaultLocale = "ja";

export function translator(locale) {
  const catalog = catalogs[locale];
  const numbers = new Intl.NumberFormat(locale);
  return (key, values = {}) => {
    if (!Object.hasOwn(catalog, key)) throw new Error("Missing translation: " + key);
    return catalog[key].replace(/\{(\w+)\}/g, (_, name) => {
      const value = values[name];
      if (value === undefined) throw new Error("Missing value for " + key + ": " + name);
      return typeof value === "number" || typeof value === "bigint" ? numbers.format(value) : String(value);
    });
  };
}

export const translateJapanese = translator(defaultLocale);

export class SaveFormatError extends Error {
  constructor(key) {
    super(translateJapanese(key));
    this.key = key;
  }
}
