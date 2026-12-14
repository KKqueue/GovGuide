import { useState, useEffect, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { fetchServices } from "../api/services";
import ServiceCard from "../components/ServiceCard";
import CategoryFilter, { extractCategories, getDisplayCategory } from "../components/CategoryFilter";
import { SkeletonGrid } from "../components/LoadingSpinner";
import { searchServices } from "../utils/searchServices";
import { sortByPopular } from "../utils/popularServices";
import { useLanguage } from "../hooks/useLanguage";

const PAGE_SIZE = 12;

// The catalogue: every service, searchable and filtered by category. /services?search=… opens it searched.
export default function Services() {
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [params] = useSearchParams();
  const asked = params.get("search") || "";
  const [search, setSearch] = useState(asked);
  const [activeCategory, setActiveCategory] = useState("All");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const { t } = useLanguage();

  useEffect(() => {
    loadServices();
  }, []);

  // A new ?search= (a link from a checklist, the product page) replaces what is in the box.
  useEffect(() => {
    setSearch(asked);
  }, [asked]);

  async function loadServices() {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchServices();
      setServices(data);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  const categories = useMemo(() => extractCategories(services), [services]);
  const sorted = useMemo(() => sortByPopular(services), [services]);

  const filtered = useMemo(() => {
    let list = sorted;
    if (activeCategory !== "All") {
      list = list.filter((s) => getDisplayCategory(s.category) === activeCategory);
    }
    return searchServices(list, search);
  }, [sorted, activeCategory, search]);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [activeCategory, search]);

  useEffect(() => {
    document.title = t("services_title_doc");
  }, [t]);

  return (
    <>
      {loading && <div className="loading-bar" aria-hidden="true" />}
      <section id="services-section" className="services-section services-page" aria-labelledby="page-title">
        <div className="shell">
          <div className="section-heading">
            <div>
              <h1 id="page-title">{t("choose_service")}</h1>
            </div>
            <p className="section-intro">
              {t("services_intro")}
            </p>
          </div>

          <section className="catalogue-panel" aria-labelledby="catalogue-title">
            <div className="catalogue-heading">
              <div>
                <h2 id="catalogue-title">{t("find_starting_point")}</h2>
                <span className="services-count" aria-live="polite">
                  {!loading && `${filtered.length} ${t("services_available")}`}
                </span>
              </div>
              <label className="search-control" htmlFor="service-search">
                <span>{t("search_services")}</span>
                <input
                  id="service-search"
                  type="search"
                  placeholder={t("search_placeholder")}
                  autoComplete="off"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>
            </div>

            {!loading && categories.length > 1 && (
              <CategoryFilter categories={categories} active={activeCategory} onChange={setActiveCategory} />
            )}

            {loading && <SkeletonGrid count={6} />}

            {error && (
              <div className="state-panel state-error" role="alert">
                <strong>{t("error_load_title")}</strong>
                <p>{t("error_load_msg")}</p>
                <button className="button button-secondary" type="button" onClick={loadServices}>
                  {t("try_again")}
                </button>
              </div>
            )}

            {!loading && !error && filtered.length === 0 && (
              <div className="state-panel">
                <strong>{t("no_matching")}</strong>
                <p>{t("no_matching_hint")}</p>
              </div>
            )}

            {!loading && !error && filtered.length > 0 && (
              <>
                <div className="catalogue-list" aria-live="polite">
                  {filtered.slice(0, visibleCount).map((s) => (
                    <ServiceCard key={s.serviceCode} service={s} />
                  ))}
                </div>
                {visibleCount < filtered.length && (
                  <div className="load-more">
                    <button
                      className="button button-secondary"
                      type="button"
                      onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                    >
                      {t("show_more")} ({filtered.length - visibleCount} {t("remaining")})
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      </section>
    </>
  );
}
