import { useRef } from "react";
import { useLanguage } from "../../hooks/useLanguage";
import { useSectionMotion, gsap } from "./motion";
import { fill, checkedDate } from "./format";

// One drawn mark per tool. Every stroke has pathLength 1, so each one draws in the same way.
const GLYPHS = {
  hindi: (
    <>
      <rect x="6" y="10" width="52" height="40" rx="6" className="pp-dim" pathLength="1" />
      <text x="19" y="38" fontSize="15" textAnchor="middle">Aa</text>
      <text x="45" y="39" fontSize="18" textAnchor="middle" lang="hi">अ</text>
      <path d="M32 18v24" className="pp-dim" pathLength="1" />
    </>
  ),
  offline: (
    <>
      <path d="M8 26c13-12 35-12 48 0" className="pp-dim" pathLength="1" />
      <path d="M16 34c9-8 23-8 32 0" className="pp-dim" pathLength="1" />
      <path d="M10 12 54 52" pathLength="1" />
      <rect x="20" y="40" width="24" height="16" rx="3" pathLength="1" />
      <path d="M25 46h14M25 51h9" pathLength="1" />
    </>
  ),
  share: (
    <>
      <rect x="10" y="8" width="30" height="40" rx="4" className="pp-dim" pathLength="1" />
      <path d="M17 18h16M17 25h16M17 32h10" className="pp-dim" pathLength="1" />
      <path d="M36 44h18M46 36l8 8-8 8" pathLength="1" />
    </>
  ),
  wallet: (
    <>
      <path d="M8 20h44a4 4 0 0 1 4 4v24a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4z" pathLength="1" />
      <path d="M8 20l34-10 4 10" className="pp-dim" pathLength="1" />
      <path d="M42 32h14v10H42a5 5 0 0 1 0-10z" pathLength="1" />
    </>
  ),
  saved: (
    <>
      <rect x="12" y="6" width="40" height="52" rx="5" className="pp-dim" pathLength="1" />
      <path d="m19 20 4 4 7-8M19 34l4 4 7-8" pathLength="1" />
      <path d="M36 20h9M36 34h9M19 48h26" className="pp-dim" pathLength="1" />
    </>
  ),
  dated: (
    <>
      <rect x="8" y="12" width="48" height="44" rx="5" className="pp-dim" pathLength="1" />
      <path d="M8 24h48M20 6v12M44 6v12" className="pp-dim" pathLength="1" />
      <path d="m22 40 7 7 14-14" pathLength="1" />
    </>
  ),
};

const TOOLS = ["hindi", "offline", "share", "wallet", "saved", "dated"];

export default function Toolkit({ facts }) {
  const { t, lang } = useLanguage();
  const scope = useRef(null);
  const hero = facts?.hero;

  useSectionMotion(scope, ({ wide }) => {
    const section = scope.current;
    const cells = gsap.utils.toArray(".pp-kit__cell", section);
    cells.forEach((cell, i) => {
      const tl = gsap.timeline({
        scrollTrigger: { trigger: wide ? section.querySelector(".pp-kit__grid") : cell, start: wide ? "top 70%" : "top 82%", toggleActions: "play none none none" },
        delay: wide ? i * 0.12 : 0,
      });
      tl.fromTo(cell.querySelectorAll(".pp-glyph [pathLength]"), { strokeDasharray: 1, strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.9, stagger: 0.12, ease: "power2.inOut" })
        .from(cell.querySelectorAll(".pp-glyph text"), { autoAlpha: 0, y: 6, duration: 0.4, stagger: 0.12 }, 0.3)
        .from(cell.querySelectorAll("h3, p:not(.pp-flip)"), { autoAlpha: 0, y: 14, duration: 0.6, stagger: 0.08, ease: "power3.out" }, 0.15);
    });

    // The Hindi cell turns a real service name between its two languages, every few seconds while on screen.
    const flip = section.querySelector(".pp-flip");
    if (flip) {
      const [first, second] = flip.querySelectorAll("span");
      const loop = gsap.timeline({ repeat: -1, repeatDelay: 1.6, paused: true, defaults: { duration: 0.5, ease: "power3.inOut" } });
      loop.to(first, { yPercent: -100, autoAlpha: 0 }, 1.6)
        .fromTo(second, { yPercent: 100, autoAlpha: 0 }, { yPercent: 0, autoAlpha: 1 }, 1.6)
        .to(second, { yPercent: -100, autoAlpha: 0 }, 3.8)
        // Not rendered up front: that would hide the English name before the loop ever plays.
        .fromTo(first, { yPercent: 100, autoAlpha: 0 }, { yPercent: 0, autoAlpha: 1, immediateRender: false }, 3.8);
      gsap.set(second, { autoAlpha: 0 });
      gsap.timeline({ scrollTrigger: { trigger: flip, start: "top 90%", end: "bottom top", onToggle: (self) => (self.isActive ? loop.play() : loop.pause()) } });
    }
  }, [lang, hero]);

  return (
    <section className="pp-section pp-night pp-kit" ref={scope} aria-labelledby="pp-kit-title">
      <div className="pp-shell">
        <h2 id="pp-kit-title" className="pp-h2">{t("pp_kit_h")}</h2>
        <ul className="pp-kit__grid">
          {TOOLS.map((tool) => (
            <li className={`pp-kit__cell pp-kit__cell--${tool}`} key={tool}>
              <svg className="pp-glyph" viewBox="0 0 64 64" aria-hidden="true">{GLYPHS[tool]}</svg>
              <div>
                <h3>{t(`pp_kit_${tool}_t`)}</h3>
                <p>{t(`pp_kit_${tool}_d`)}</p>
              </div>
              {tool === "dated" && hero?.checkedOn && (
                <p className="pp-kit__date">{fill(t("pp_checked_on"), { date: checkedDate(hero.checkedOn, lang) })}</p>
              )}
              {tool === "hindi" && hero?.name?.hi && (
                <p className="pp-flip" aria-hidden="true">
                  <span lang="en">{hero.name.en}</span>
                  <span lang="hi">{hero.name.hi}</span>
                </p>
              )}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
