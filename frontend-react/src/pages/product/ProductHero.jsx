import { useMemo, useRef } from "react";
import { Link } from "react-router-dom";
import { useLanguage } from "../../hooks/useLanguage";
import { useSectionMotion, gsap, ScrollTrigger } from "./motion";
import { fill, rupees, checkedDate, number, documentLabel, timeText } from "./format";
import { Address, Tick } from "./parts";

// Where each official address sits in the field: spread around the edges and the sheet, never across the headline.
function spots(count) {
  let seed = 0x2e3cc5b2;
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [];
  while (out.length < count) {
    const x = 2 + random() * 84;
    const y = 3 + random() * 92;
    if (x < 50 && y > 12 && y < 88) continue;
    out.push({ left: `${x.toFixed(1)}%`, top: `${y.toFixed(1)}%` });
  }
  return out;
}

export default function ProductHero({ facts, servicesCount }) {
  const { t, lang } = useLanguage();
  const scope = useRef(null);
  const hero = facts?.hero;
  const hosts = useMemo(() => facts?.sources?.sample || [], [facts]);
  const places = useMemo(() => spots(hosts.length), [hosts.length]);
  const ticked = 2;

  useSectionMotion(scope, ({ wide }) => {
    const tl = gsap.timeline({ defaults: { ease: "expo.out", duration: 1 } });
    tl.from(".pp-hero__line", { yPercent: 108, duration: 1.15, stagger: 0.09 })
      .from(".pp-hero__lede, .pp-hero__actions, .pp-hero__count", { autoAlpha: 0, y: 18, stagger: 0.08, duration: 0.8 }, 0.45)
      .from(".pp-addrfield li", { autoAlpha: 0, scale: 0.5, duration: 0.7, stagger: { each: 0.03, from: "random" } }, 0.1);
    if (hero) {
      tl.from(".pp-sheet", { autoAlpha: 0, y: 70, rotate: -3, duration: 1.1 }, 0.55)
        .from(".pp-sheet__title, .pp-sheet__checked, .pp-fact, .pp-docs li", { autoAlpha: 0, x: -14, stagger: 0.08, duration: 0.6 }, 0.95)
        .from(".pp-sheet .pp-addr", {
          x: () => gsap.utils.random(wide ? -520 : -160, wide ? -140 : 160),
          y: () => gsap.utils.random(-300, 300),
          rotate: () => gsap.utils.random(-24, 24),
          autoAlpha: 0,
          duration: 1.3,
          stagger: 0.09,
          ease: "power4.out",
        }, 1.05)
        .from(".pp-docs .is-ticked .pp-tick", { scale: 0.3, rotate: -30, autoAlpha: 0, duration: 0.45, stagger: 0.25, ease: "back.out(2)" }, 2.1)
        .fromTo(".pp-docs .is-ticked .pp-tick path", { strokeDasharray: 1, strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.45, stagger: 0.25, ease: "power2.out" }, 2.15)
        .from(".pp-meter > span", { scaleX: 0, duration: 1.1, ease: "power2.inOut" }, 2.1)
        .from(".pp-sheet__status", { autoAlpha: 0, duration: 0.4 }, 2.6)
        .to(".pp-addrfield li:not(.is-match)", { autoAlpha: 0.14, duration: 1.4, ease: "power2.out" }, 2.3);
    }
    // The addresses keep drifting while the hero is on screen, and stop when it is not.
    const drift = gsap.to(".pp-addrfield li", {
      x: () => gsap.utils.random(-14, 14),
      y: () => gsap.utils.random(-10, 10),
      duration: () => gsap.utils.random(3.5, 6.5),
      repeat: -1, yoyo: true, ease: "sine.inOut", paused: true,
    });
    tl.call(() => drift.play());
    ScrollTrigger.create({ trigger: scope.current, start: "top top", end: "bottom top", onToggle: (self) => (self.isActive && tl.progress() === 1 ? drift.play() : drift.pause()) });
    if (wide && hero) {
      gsap.to(".pp-sheet", { yPercent: -10, ease: "none", scrollTrigger: { trigger: scope.current, start: "top top", end: "bottom top", scrub: true } });
    }
  }, [hero, hosts.length, lang]);

  return (
    <section className="pp-hero pp-night" ref={scope} aria-labelledby="pp-title">
      {hosts.length > 0 && (
        <>
          <p className="pp-sr">{fill(t("pp_field_label"), { hosts: number(facts.sources.hosts, lang) })}</p>
          <ul className="pp-addrfield" aria-hidden="true">
            {hosts.map((host, i) => (
              <li key={host} style={places[i]} className={hero && host === hero.fee?.host ? "is-match" : undefined}>{host}</li>
            ))}
          </ul>
        </>
      )}
      <div className="pp-shell pp-hero__grid">
        <div className="pp-hero__copy">
          <h1 id="pp-title" className="pp-hero__h">
            <span className="pp-mask"><span className="pp-hero__line">{t("pp_h1_a")}</span></span>
            <span className="pp-mask"><span className="pp-hero__line">{t("pp_h1_b")}</span></span>
          </h1>
          <p className="pp-hero__lede">{t("pp_lede")}</p>
          <div className="pp-hero__actions">
            <Link className="pp-btn pp-btn--primary" to="/services">{t("pp_cta")}</Link>
            <a className="pp-btn pp-btn--ghost" href="#pp-how">{t("pp_cta2")}</a>
          </div>
          <p className="pp-hero__count" aria-live="polite">
            {servicesCount ? fill(t("pp_hero_count"), { services: number(servicesCount, lang) }) : ""}
          </p>
        </div>

        {hero && (
          <figure className="pp-sheet" aria-label={t("pp_sheet_label")}>
            <p className="pp-sheet__title">{(lang === "hi" && hero.name.hi) || hero.name.en}</p>
            {hero.checkedOn && <p className="pp-sheet__checked">{fill(t("pp_checked_on"), { date: checkedDate(hero.checkedOn, lang) })}</p>}
            <dl className="pp-facts">
              {hero.fee && (
                <div className="pp-fact">
                  <dt>{t("pp_fee")}</dt>
                  <dd><span className="pp-fact__value">{rupees(hero.fee.amount, lang)}</span><Address host={hero.fee.host} /></dd>
                </div>
              )}
              {hero.time && (
                <div className="pp-fact">
                  <dt>{t("pp_time_limit")}</dt>
                  <dd><span className="pp-fact__value">{timeText(hero.time, t)}</span><Address host={hero.time.host} /></dd>
                </div>
              )}
            </dl>
            <ul className="pp-docs" aria-label={t("pp_documents")}>
              {hero.documents.map((doc, i) => (
                <li key={doc.code} className={i < ticked ? "is-ticked" : undefined}>
                  <Tick />
                  <span>{documentLabel(doc, lang)}</span>
                  <Address host={doc.host} />
                </li>
              ))}
            </ul>
            <div className="pp-sheet__foot">
              <div className="pp-meter" role="img" aria-label={fill(t("pp_ready_count"), { done: ticked, total: hero.documents.length })}>
                <span style={{ transform: `scaleX(${hero.documents.length ? ticked / hero.documents.length : 0})` }} />
              </div>
              <p className="pp-sheet__status">{fill(t("pp_ready_count"), { done: number(ticked, lang), total: number(hero.documents.length, lang) })}</p>
            </div>
          </figure>
        )}
      </div>
    </section>
  );
}
