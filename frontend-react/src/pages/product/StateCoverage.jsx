import { useEffect, useMemo, useRef, useState } from "react";
import { useLanguage } from "../../hooks/useLanguage";
import { INDIAN_STATES, savedState } from "../../i18n/states";
import { useSectionMotion, gsap, prefersMotion } from "./motion";
import { Address } from "./parts";
import { fill, rupees, number } from "./format";

const PREFERRED_ORDER = ["TN", "KA", "MH"];

export default function StateCoverage({ facts }) {
  const { t, lang } = useLanguage();
  const scope = useRef(null);
  const states = facts?.states;
  const example = facts?.stateExample;
  // The checked states that have a version of the example, TN, KA and MH first.
  const order = useMemo(() => {
    const checkedCodes = (states?.checked || []).map((s) => s.code);
    return [...PREFERRED_ORDER.filter((c) => checkedCodes.includes(c)), ...checkedCodes.filter((c) => !PREFERRED_ORDER.includes(c))]
      .filter((c) => example?.byState?.[c]);
  }, [states, example]);
  const mine = savedState();
  const [selected, setSelected] = useState(order.includes(mine) ? mine : order[0]);
  const [touched, setTouched] = useState(false);

  // Walks through the checked states while the section is on screen, until the visitor picks one.
  useEffect(() => {
    if (touched || order.length < 2 || !prefersMotion() || typeof IntersectionObserver !== "function") return undefined;
    let timer = null;
    const observer = new IntersectionObserver(([entry]) => {
      clearInterval(timer);
      if (entry.isIntersecting) {
        timer = setInterval(() => setSelected((code) => order[(order.indexOf(code) + 1) % order.length]), 3600);
      }
    }, { threshold: 0.4 });
    observer.observe(scope.current);
    return () => { clearInterval(timer); observer.disconnect(); };
  }, [touched, order]);

  useSectionMotion(scope, () => {
    const section = scope.current;
    const enter = { trigger: section.querySelector(".pp-states__grid"), start: "top 75%", toggleActions: "play none none none" };
    const tl = gsap.timeline({ scrollTrigger: enter });
    // The other states ripple in from the middle; the checked ones land last, in one tween each, so no two tweens share a tile.
    tl.from("span.pp-tile", { autoAlpha: 0, scale: 0.6, duration: 0.5, ease: "back.out(1.7)", stagger: { grid: "auto", from: "center", amount: 0.7 } })
      .from("button.pp-tile", { autoAlpha: 0, scale: 0.6, y: -10, duration: 0.5, ease: "back.out(3)", stagger: 0.12 }, ">-0.1")
      .from(".pp-statecard", { autoAlpha: 0, x: 30, duration: 0.6, ease: "power3.out" }, "<");
    section.querySelectorAll("[data-count]").forEach((el) => {
      const end = Number(el.dataset.count);
      const counter = { n: 0 };
      tl.fromTo(counter, { n: 0 }, {
        n: end, duration: 1.4, ease: "power2.out",
        onUpdate: () => { el.textContent = number(Math.round(counter.n), lang); },
        onComplete: () => { el.textContent = number(end, lang); },
      }, 0.1);
    });
    return () => section.querySelectorAll("[data-count]").forEach((el) => { el.textContent = number(Number(el.dataset.count), lang); });
  }, [lang, states?.facts]);

  // The card changes state with a short slide, so the new facts read as a new state, not an edit.
  const card = useRef(null);
  useEffect(() => {
    if (!card.current || !prefersMotion()) return;
    gsap.fromTo(card.current.querySelectorAll(".pp-statecard__state, .pp-statecard__service, .pp-fact"), { autoAlpha: 0, y: 10 }, { autoAlpha: 1, y: 0, duration: 0.45, stagger: 0.05, ease: "power2.out", overwrite: true });
  }, [selected]);

  if (!states || !states.checked.length) return null;
  const version = example?.byState?.[selected];
  const stateLabel = (code) => {
    const found = INDIAN_STATES.find((s) => s.code === code);
    return found ? (lang === "hi" ? found.hi : found.en) : code;
  };
  const pick = (code) => { setTouched(true); setSelected(code); };

  return (
    <section className="pp-section pp-day-2 pp-states" ref={scope} aria-labelledby="pp-states-title">
      <div className="pp-shell">
        <h2 id="pp-states-title" className="pp-h2">{t("pp_states_h")}</h2>
        <div className="pp-figs">
          <p className="pp-fig"><b data-count={states.facts}>{number(states.facts, lang)}</b><span>{t("pp_fig_facts")}</span></p>
          <p className="pp-fig"><b><span data-count={states.versions}>{number(states.versions, lang)}</span> / {number(states.possible, lang)}</b><span>{t("pp_fig_versions")}</span></p>
          <p className="pp-fig"><b><span data-count={states.checked.length}>{number(states.checked.length, lang)}</span> / {number(states.all, lang)}</b><span>{t("pp_fig_states")}</span></p>
        </div>

        <div className="pp-states__grid">
          <div>
            <p className="pp-lead">{fill(t("pp_states_p"), { facts: number(states.facts, lang), versions: number(states.versions, lang), possible: number(states.possible, lang) })}</p>
            <div className="pp-tiles" role="group" aria-label={t("pp_pick_state")}>
              {INDIAN_STATES.map((s) => {
                const checked = states.checked.find((c) => c.code === s.code);
                const name = lang === "hi" ? s.hi : s.en;
                if (checked && example?.byState?.[s.code]) {
                  return (
                    <button key={s.code} type="button" className="pp-tile" aria-pressed={selected === s.code} onClick={() => pick(s.code)}
                      aria-label={`${name}: ${fill(t("pp_state_services"), { n: number(checked.services, lang) })}`}>
                      <b>{s.code}</b><span>{name}</span>
                    </button>
                  );
                }
                return <span key={s.code} className="pp-tile" title={name}><b>{s.code}</b><span>{name}</span></span>;
              })}
            </div>
            <p className="pp-tiles__legend">
              <span><i aria-hidden="true" />{t("pp_legend_checked")}</span>
              <span><i className="is-open" aria-hidden="true" />{t("pp_legend_open")}</span>
            </p>
          </div>

          {version && (
            <article className="pp-statecard" ref={card} aria-live="polite" aria-labelledby="pp-statecard-state">
              <h3 className="pp-statecard__state" id="pp-statecard-state">{stateLabel(selected)}</h3>
              <p className="pp-statecard__service">{(lang === "hi" && example.name.hi) || example.name.en}</p>
              <dl className="pp-facts">
                {version.localName && (
                  <div className="pp-fact"><dt>{t("pp_called")}</dt><dd><span className="pp-fact__value">{(lang === "hi" && version.localName.hi) || version.localName.en}</span></dd></div>
                )}
                {version.fee && (
                  <div className="pp-fact"><dt>{t("pp_fee")}</dt><dd><span className="pp-fact__value">{rupees(version.fee.amount, lang)}</span><Address host={version.fee.host} /></dd></div>
                )}
                {version.days != null && (
                  <div className="pp-fact"><dt>{t("pp_time_limit")}</dt><dd><span className="pp-fact__value">{fill(t("pp_days"), { n: number(version.days, lang) })}</span></dd></div>
                )}
                {version.office && (
                  <div className="pp-fact"><dt>{t("pp_office")}</dt><dd><span className="pp-fact__value">{(lang === "hi" && version.office.hi) || version.office.en}</span><Address host={version.office.host} /></dd></div>
                )}
                {version.apply && (
                  <div className="pp-fact"><dt>{t("pp_apply_online")}</dt><dd><Address host={version.apply} /></dd></div>
                )}
              </dl>
              <p className="pp-statecard__note">{t("pp_states_note")}</p>
            </article>
          )}
        </div>
      </div>
    </section>
  );
}
