import { Link } from "react-router-dom";
import { useLanguage } from "../hooks/useLanguage";
import { getServiceNameHi } from "../i18n/serviceNames";

/**
 * "Get these first": the services that issue documents every applicant needs, earliest first, ending at this
 * service. Each step opens that service's own page.
 */
export default function PrerequisitePath({ steps, current }) {
  const { lang, t } = useLanguage();
  if (!steps?.length) return null;
  const name = (step) => (lang === "hi" && getServiceNameHi(step.serviceCode)) || step.name;
  return (
    <section className="prerequisite-path" aria-labelledby="prerequisite-path-title">
      <h3 id="prerequisite-path-title">{t("path_title")}</h3>
      <p className="prerequisite-path-intro">{t("path_intro")}</p>
      <ol className="prerequisite-path-steps">
        {steps.map((step) => (
          <li key={step.serviceCode}>
            <Link to={`/service/${step.serviceCode.toLowerCase()}`}>{name(step)}</Link>
          </li>
        ))}
        <li aria-current="step">
          <span>{current}</span>
          <small>{t("path_this_service")}</small>
        </li>
      </ol>
    </section>
  );
}
