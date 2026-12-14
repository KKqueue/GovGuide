import { useEffect, useLayoutEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import facts from "virtual:product-facts";
import { fetchServices } from "../api/services";
import { useLanguage } from "../hooks/useLanguage";
import ProductHero from "./product/ProductHero";
import { TheGuess, TheCut } from "./product/RouteStory";
import HowItWorks from "./product/HowItWorks";
import StateCoverage from "./product/StateCoverage";
import Toolkit from "./product/Toolkit";
import Audience from "./product/Audience";
import FindService from "./product/FindService";
import { refreshMotion } from "./product/motion";
import "./product/product.css";

// The front page: what GovGuide solves, what it replaces, how it works and who it is for.
// Every number on it comes from content/ at build time or from the live service list.
export default function Product() {
  const { t } = useLanguage();
  const location = useLocation();
  const navigate = useNavigate();
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  // The catalogue used to live on this page; old links to it go to its new address.
  useEffect(() => {
    if (location.hash === "#services-section") navigate("/services", { replace: true });
  }, [location.hash, navigate]);

  // The site's header and footer take the page's ink while it is open.
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.classList.add("route-product");
    return () => root.classList.remove("route-product");
  }, []);

  useEffect(() => {
    document.title = t("pp_title_doc");
  }, [t]);

  useEffect(() => {
    let cancelled = false;
    fetchServices()
      .then((data) => { if (!cancelled) setServices(data); })
      .catch(() => { if (!cancelled) setFailed(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  // Pinned sections measure the page; measure again once the type and the service list have arrived.
  useEffect(() => {
    if (document.fonts?.ready) document.fonts.ready.then(refreshMotion);
  }, []);
  useEffect(() => {
    if (!loading) requestAnimationFrame(refreshMotion);
  }, [loading]);

  return (
    <div className="pp">
      <ProductHero facts={facts} servicesCount={services.length} />
      <TheGuess />
      <TheCut />
      <HowItWorks facts={facts} services={services} />
      <StateCoverage facts={facts} />
      <Toolkit facts={facts} />
      <Audience />
      <FindService services={services} loading={loading} failed={failed} />
    </div>
  );
}
