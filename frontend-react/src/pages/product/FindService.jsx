import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useLanguage } from "../../hooks/useLanguage";
import { searchServices } from "../../utils/searchServices";
import { sortByPopular } from "../../utils/popularServices";
import { codeToName } from "../../utils/serviceNames";
import { getServiceNameHi, getCategoryNameHi } from "../../i18n/serviceNames";
import { getDisplayCategory } from "../../components/CategoryFilter";
import { useSectionMotion, gsap } from "./motion";
import { fill, number } from "./format";

const SHOWN = 5;

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
    </svg>
  );
}

export default function FindService({ services, loading, failed }) {
  const { t, lang } = useLanguage();
  const scope = useRef(null);
  const [query, setQuery] = useState("");
  const ordered = useMemo(() => sortByPopular(services), [services]);
  const found = useMemo(() => searchServices(ordered, query), [ordered, query]);
  const shown = found.slice(0, SHOWN);

  useSectionMotion(scope, () => {
    gsap.from(scope.current.querySelectorAll(".pp-h2, .pp-find__form, .pp-open > *"), {
      autoAlpha: 0, y: 18, duration: 0.7, stagger: 0.08, ease: "power3.out",
      scrollTrigger: { trigger: scope.current, start: "top 75%", toggleActions: "play none none none" },
    });
  }, [lang]);

  const name = (s) => (lang === "hi" && getServiceNameHi(s.serviceCode)) || s.name || codeToName(s.serviceCode);
  const category = (s) => {
    const shownCategory = getDisplayCategory(s.category);
    return lang === "hi" ? getCategoryNameHi(shownCategory) : shownCategory;
  };
  const allLink = query.trim() ? `/services?search=${encodeURIComponent(query.trim())}` : "/services";

  return (
    <section className="pp-section pp-day-2 pp-find" ref={scope} aria-labelledby="pp-find-title">
      <div className="pp-shell pp-find__grid">
        <div>
          <h2 id="pp-find-title" className="pp-h2">{t("pp_find_h")}</h2>
          <div className="pp-open">
            <p>{t("pp_open")}</p>
            <p>{t("about_privacy_desc")}</p>
            <small><strong>{t("independent_guide")}.</strong> {t("not_official")}</small>
          </div>
        </div>

        <div className="pp-find__form">
          <label htmlFor="pp-find-input">{t("search_services")}</label>
          <div className="pp-find__field">
            <SearchIcon />
            <input id="pp-find-input" className="pp-find__input" type="search" autoComplete="off"
              placeholder={t("pp_find_placeholder")} value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <ul className="pp-find__results" aria-live="polite">
            {loading && <li className="pp-find__empty">{t("pp_find_loading")}</li>}
            {failed && <li className="pp-find__empty">{t("error_load_msg")}</li>}
            {!loading && !failed && shown.length === 0 && <li className="pp-find__empty">{t("pp_find_none")}</li>}
            {shown.map((s) => (
              <li key={s.serviceCode}>
                <Link to={`/service/${s.serviceCode.toLowerCase()}`}>
                  <span>{name(s)}</span>
                  <small>{category(s)}</small>
                </Link>
              </li>
            ))}
          </ul>
          <Link className="pp-btn pp-btn--primary pp-find__all" to={allLink}>
            {services.length ? fill(t("pp_find_all"), { n: number(services.length, lang) }) : t("pp_find_all_plain")}
          </Link>
        </div>
      </div>
    </section>
  );
}
