import { useLanguage } from "../../hooks/useLanguage";

function AddressIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M8 1.8 13.5 4v3.6c0 3.2-2.3 5.6-5.5 6.6-3.2-1-5.5-3.4-5.5-6.6V4z" />
      <path d="m5.6 8 1.7 1.7L10.6 6.4" />
    </svg>
  );
}

// The official web address a fact was checked on: the tag every fact on the product page carries.
export function Address({ host }) {
  const { t } = useLanguage();
  if (!host) return null;
  return (
    <span className="pp-addr" title={t("pp_source")}>
      <AddressIcon />
      <span><span className="pp-sr">{t("pp_source")}: </span>{host}</span>
    </span>
  );
}

export function Tick() {
  return (
    <span className="pp-tick" aria-hidden="true">
      <svg viewBox="0 0 16 16"><path d="M3.5 8.4 6.6 11.4 12.6 4.8" pathLength="1" /></svg>
    </span>
  );
}
