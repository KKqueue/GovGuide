import { useMemo, useRef } from "react";
import { useLanguage } from "../../hooks/useLanguage";
import { searchServices } from "../../utils/searchServices";
import { codeToName } from "../../utils/serviceNames";
import { getServiceNameHi } from "../../i18n/serviceNames";
import { useSectionMotion, gsap } from "./motion";
import { Address, Tick } from "./parts";
import { fill, rupees, checkedDate, number, documentLabel, timeText } from "./format";

// The query the search panel types: a real slip, found by the site's real search.
const DEMO_QUERY = "pasport";

function serviceName(service, lang) {
  return (lang === "hi" && getServiceNameHi(service.serviceCode)) || service.name || codeToName(service.serviceCode);
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
    </svg>
  );
}

export default function HowItWorks({ facts, services }) {
  const { t, lang } = useLanguage();
  const scope = useRef(null);
  const hero = facts?.hero;
  const results = useMemo(() => searchServices(services, DEMO_QUERY).slice(0, 3), [services]);

  useSectionMotion(scope, ({ wide }) => {
    const section = scope.current;
    const panels = gsap.utils.toArray(".pp-panel", section);
    const steps = gsap.utils.toArray(".pp-step", section);
    const typed = section.querySelector(".pp-typed");
    const typing = { n: 0 };
    const type = (tl, at) => tl.fromTo(typing, { n: 0 }, {
      n: DEMO_QUERY.length, duration: 0.9, ease: "none",
      onUpdate: () => { typed.textContent = DEMO_QUERY.slice(0, Math.round(typing.n)); },
    }, at);

    if (wide && panels.length === 3) {
      const stage = section.querySelector(".pp-panels");
      stage.classList.add("is-staged");
      const tl = gsap.timeline({
        defaults: { ease: "power2.out" },
        scrollTrigger: { trigger: section, start: "top top", end: "+=260%", pin: true, scrub: 0.6, anticipatePin: 1 },
      });
      tl.set(panels.slice(1), { autoAlpha: 0 }, 0).set(steps.slice(1), { opacity: 0.3 }, 0);
      type(tl, 0.1);
      tl.from(".pp-results li", { autoAlpha: 0, y: 12, stagger: 0.12, duration: 0.4 }, 1.0)
        .addLabel("see", 2)
        .to(panels[0], { autoAlpha: 0, y: -30, duration: 0.5 }, "see")
        .fromTo(panels[1], { autoAlpha: 0, y: 40 }, { autoAlpha: 1, y: 0, duration: 0.6 }, "see+=0.2")
        .to(steps[0], { opacity: 0.3, duration: 0.3 }, "see").to(steps[1], { opacity: 1, duration: 0.3 }, "see")
        .from(panels[1].querySelectorAll(".pp-fact, .pp-addr"), { autoAlpha: 0, x: -12, stagger: 0.1, duration: 0.4 }, "see+=0.6")
        .addLabel("tick", 4)
        .to(panels[1], { autoAlpha: 0, y: -30, duration: 0.5 }, "tick")
        .fromTo(panels[2], { autoAlpha: 0, y: 40 }, { autoAlpha: 1, y: 0, duration: 0.6 }, "tick+=0.2")
        .to(steps[1], { opacity: 0.3, duration: 0.3 }, "tick").to(steps[2], { opacity: 1, duration: 0.3 }, "tick")
        .from(panels[2].querySelectorAll(".pp-tick"), { scale: 0.3, rotate: -30, autoAlpha: 0, stagger: 0.3, duration: 0.4, ease: "back.out(2)" }, "tick+=0.7")
        .from(panels[2].querySelector(".pp-meter > span"), { scaleX: 0, duration: 1.3, ease: "none" }, "tick+=0.7")
        .from(panels[2].querySelector(".pp-ready"), { autoAlpha: 0, scale: 0.7, duration: 0.4, ease: "back.out(2)" }, ">")
        .to({}, { duration: 0.6 });
      return () => {
        stage.classList.remove("is-staged");
        typed.textContent = DEMO_QUERY;
      };
    }

    const enter = (el) => ({ trigger: el, start: "top 75%", toggleActions: "play none none none" });
    if (panels[0]) {
      const tl = gsap.timeline({ scrollTrigger: enter(panels[0]) });
      type(tl, 0);
      tl.from(panels[0].querySelectorAll(".pp-results li"), { autoAlpha: 0, y: 12, stagger: 0.12, duration: 0.4 });
    }
    if (panels[1]) gsap.from(panels[1].querySelectorAll(".pp-fact, .pp-addr"), { autoAlpha: 0, x: -12, stagger: 0.1, duration: 0.4, scrollTrigger: enter(panels[1]) });
    if (panels[2]) {
      gsap.timeline({ scrollTrigger: enter(panels[2]) })
        .from(panels[2].querySelectorAll(".pp-tick"), { scale: 0.3, autoAlpha: 0, stagger: 0.25, duration: 0.4, ease: "back.out(2)" })
        .from(panels[2].querySelector(".pp-meter > span"), { scaleX: 0, duration: 1, ease: "power2.inOut" }, 0);
    }
    return () => { typed.textContent = DEMO_QUERY; };
  }, [lang, hero, results.length]);

  const docs = hero?.documents || [];
  return (
    <section id="pp-how" className="pp-section pp-day pp-how" ref={scope} aria-labelledby="pp-how-title">
      <div className="pp-shell">
        <h2 id="pp-how-title" className="pp-h2">{t("pp_how_h")}</h2>
        <div className="pp-how__grid">
          <ol className="pp-steps">
            {[1, 2, 3].map((n) => (
              <li className="pp-step" key={n}>
                <h3>{t(`pp_step${n}_t`)}</h3>
                <p>{t(`pp_step${n}_d`)}</p>
              </li>
            ))}
          </ol>

          <div className="pp-panels">
            <div className="pp-panel" aria-label={t("pp_step1_t")}>
              <div className="pp-field" aria-hidden="true"><SearchIcon /><span><span className="pp-typed">{DEMO_QUERY}</span><span className="pp-caret" /></span></div>
              <ul className="pp-results">
                {results.length > 0
                  ? results.map((s) => (
                    <li key={s.serviceCode}><span>{serviceName(s, lang)}</span></li>
                  ))
                  : hero && <li><span>{(lang === "hi" && hero.name.hi) || hero.name.en}</span></li>}
              </ul>
            </div>

            {hero && (
              <div className="pp-panel" aria-label={t("pp_step2_t")}>
                <p className="pp-panel__title">{(lang === "hi" && hero.name.hi) || hero.name.en}</p>
                <dl className="pp-facts">
                  {hero.fee && <div className="pp-fact"><dt>{t("pp_fee")}</dt><dd><span className="pp-fact__value">{rupees(hero.fee.amount, lang)}</span></dd></div>}
                  {hero.time && <div className="pp-fact"><dt>{t("pp_time_limit")}</dt><dd><span className="pp-fact__value">{timeText(hero.time, t)}</span></dd></div>}
                  {hero.checkedOn && <div className="pp-fact"><dt>{t("pp_last_checked")}</dt><dd><span className="pp-fact__value">{checkedDate(hero.checkedOn, lang)}</span></dd></div>}
                </dl>
                <div className="pp-sources">
                  <span>{t("pp_sources")}</span>
                  {(hero.sourceHosts || []).map((host) => <Address key={host} host={host} />)}
                </div>
              </div>
            )}

            {hero && (
              <div className="pp-panel" aria-label={t("pp_step3_t")}>
                <ul className="pp-docs">
                  {docs.map((doc) => (
                    <li key={doc.code} className="is-ticked"><Tick /><span>{documentLabel(doc, lang)}</span></li>
                  ))}
                </ul>
                <div className="pp-sheet__foot">
                  <div className="pp-meter" role="img" aria-label={fill(t("pp_ready_count"), { done: docs.length, total: docs.length })}><span /></div>
                  <span className="pp-ready">{t("pp_ready")}</span>
                </div>
                {hero.application && <p className="pp-sheet__checked">{fill(t("pp_apply_at"), { host: hero.application })}</p>}
                <p className="pp-sr">{fill(t("pp_ready_count"), { done: number(docs.length, lang), total: number(docs.length, lang) })}</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
