// Small formatting helpers for the product page, in the page's language.

export function fill(text, values) {
  return Object.entries(values).reduce((out, [key, value]) => out.replaceAll(`{${key}}`, value), text);
}

export function rupees(amount, lang) {
  const locale = lang === "hi" ? "hi-IN" : "en-IN";
  const digits = Number.isInteger(amount) ? 0 : 2;
  return "₹" + new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(amount);
}

export function number(value, lang) {
  return new Intl.NumberFormat(lang === "hi" ? "hi-IN" : "en-IN").format(value);
}

export function checkedDate(iso, lang) {
  if (!iso) return "";
  const date = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString(lang === "hi" ? "hi-IN" : "en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export function documentLabel(doc, lang) {
  return (lang === "hi" && doc.hi) || doc.en;
}

export function timeText(time, t) {
  if (!time) return null;
  return fill(t("pp_up_to"), { n: time.max, unit: t(`pp_unit_${time.unit}`) });
}
