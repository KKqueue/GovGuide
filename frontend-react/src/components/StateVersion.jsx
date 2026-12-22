import { useEffect, useState } from "react";
import { fetchStateVersion } from "../api/services";
import { useLanguage } from "../hooks/useLanguage";
import { INDIAN_STATES, saveState, savedState, stateName } from "../i18n/states";

const isWebLink = (url) => /^https?:\/\//i.test(url || "");
const CITY_HI = { Mumbai: "मुंबई", Chennai: "चेन्नई", Bengaluru: "बेंगलुरु", Ahmedabad: "अहमदाबाद", Patna: "पटना", Indore: "इंदौर", Jaipur: "जयपुर", Kolkata: "कोलकाता", Visakhapatnam: "विशाखापत्तनम", Hyderabad: "हैदराबाद", Bhubaneswar: "भुवनेश्वर", Dehradun: "देहरादून", Guwahati: "गुवाहाटी", Srinagar: "श्रीनगर", Shillong: "शिलांग", Kohima: "कोहिमा", Gangtok: "गंगटोक", Agartala: "अगरतला", "Sri Vijaya Puram": "श्री विजयपुरम", Daman: "दमन" };

function SourceLink({ url, about }) {
  const { t } = useLanguage();
  if (!isWebLink(url)) return null;
  return (
    <a className="state-source" href={url} target="_blank" rel="noopener noreferrer" aria-label={`${t("state_source")}: ${about}`}>
      {t("state_source")}
    </a>
  );
}

function amount(fee, t) {
  if (fee.unit === "percent") return `${fee.amount}%`;
  if (fee.amount === 0) return t("free");
  return `₹${fee.amount.toLocaleString("en-IN")}`;
}

/** The person's own state's place to apply, fees, office and time limit for a service each state runs. */
export default function StateVersion({ serviceCode, statesAvailable = [] }) {
  const { t, lang } = useLanguage();
  const [state, setState] = useState(savedState);
  const [version, setVersion] = useState(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const researched = statesAvailable.includes(state);

  useEffect(() => {
    setVersion(null);
    setFailed(false);
    if (!researched) return;
    let cancelled = false;
    setLoading(true);
    fetchStateVersion(serviceCode, state)
      .then((found) => { if (!cancelled) setVersion(found); })
      .catch(() => { if (!cancelled) setFailed(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [serviceCode, state, researched]);

  function choose(code) {
    setState(code);
    saveState(code);
  }

  const name = (code) => stateName(code, lang);
  const here = state ? name(state) : "";
  // Each text may carry a Hindi twin (labelHi, textHi, coversHi, basisHi, localNameHi); without one it stays English.
  const say = (item, field) => (lang === "hi" && item?.[`${field}Hi`]) || item?.[field];
  const cityEn = version?.scope?.startsWith("CITY:") ? version.scope.slice(5) : null;
  const city = cityEn && lang === "hi" ? CITY_HI[cityEn] || cityEn : cityEn;

  return (
    <section className="state-version" aria-labelledby="state-version-title">
      <div className="state-version-head">
        <h3 id="state-version-title">{t("state_title")}</h3>
        <label className="state-picker">
          <span>{t("state_choose")}</span>
          <select value={state} onChange={(e) => choose(e.target.value)}>
            <option value="">{t("state_choose_placeholder")}</option>
            {statesAvailable.length > 0 && (
              <optgroup label={t("state_group_checked")}>
                {statesAvailable.map((code) => <option key={code} value={code}>{name(code)}</option>)}
              </optgroup>
            )}
            <optgroup label={t("state_group_all")}>
              {INDIAN_STATES.filter((s) => !statesAvailable.includes(s.code)).map((s) => (
                <option key={s.code} value={s.code}>{lang === "hi" ? s.hi : s.en}</option>
              ))}
            </optgroup>
          </select>
        </label>
      </div>

      {!state && <p className="state-version-intro">{t("state_intro")}</p>}
      {state && !researched && <p className="state-version-intro">{t("state_not_yet").replace("{state}", here)}</p>}
      {loading && <p className="state-version-intro" role="status">{t("loading")}</p>}
      {failed && <p className="state-version-error" role="alert">{t("state_load_error")}</p>}

      {version && (
        <div className="state-version-body">
          <h4>{t("state_in").replace("{state}", here)}</h4>
          {version.localName && (
            <p className="state-local-name">{t("state_local_name")} <strong>{say(version, "localName")}</strong></p>
          )}
          {city && <p className="state-scope-note">{t("state_city_scope").replace("{city}", city)}</p>}

          <dl className="state-facts">
            {version.apply?.length > 0 && (
              <div>
                <dt>{t("state_where_apply")}</dt>
                <dd>
                  <ul>
                    {version.apply.map((place, i) => (
                      <li key={i}>
                        {isWebLink(place.url)
                          ? <a href={place.url} target="_blank" rel="noopener noreferrer">{say(place, "label")}</a>
                          : <span>{say(place, "label")}</span>}
                        <small>{place.mode === "OFFLINE" ? t("state_in_person") : t("state_online")}</small>
                        <SourceLink url={place.sourceUrl} about={say(place, "label")} />
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
            )}
            {version.office && (
              <div>
                <dt>{t("state_office")}</dt>
                <dd>{say(version.office, "text")} <SourceLink url={version.office.sourceUrl} about={t("state_office")} /></dd>
              </div>
            )}
            {version.fees?.length > 0 && (
              <div>
                <dt>{t("state_fees")}</dt>
                <dd>
                  <ul>
                    {version.fees.map((fee, i) => (
                      <li key={i}>
                        <strong>{amount(fee, t)}</strong> {say(fee, "covers")}
                        <SourceLink url={fee.sourceUrl} about={`${amount(fee, t)} ${say(fee, "covers") || ""}`.trim()} />
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
            )}
            {version.timeLimit && (
              <div>
                <dt>{t("state_time_limit")}</dt>
                <dd>
                  <strong>{t("state_days").replace("{n}", version.timeLimit.days)}</strong>
                  {version.timeLimit.basis && <small> {say(version.timeLimit, "basis")}</small>}
                  <SourceLink url={version.timeLimit.sourceUrl} about={t("state_time_limit")} />
                </dd>
              </div>
            )}
          </dl>

          <p className="state-checked">
            {t("state_checked").replace("{state}", here).replace("{date}", version.checkedOn)}
          </p>
        </div>
      )}
    </section>
  );
}
