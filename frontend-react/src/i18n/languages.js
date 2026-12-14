// The languages the site is written in, in the order the language menu lists them. To add one, add its texts to
// translations.js under its code and a line here; the header's menu and the saved choice both read this list.
export const LANGUAGES = [
  { code: "en", native: "English", english: "English" },
  { code: "hi", native: "हिंदी", english: "Hindi" },
];

export const DEFAULT_LANGUAGE = "en";

export function isLanguage(code) {
  return LANGUAGES.some((l) => l.code === code);
}
