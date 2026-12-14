import { useRef } from "react";
import { useLanguage } from "../../hooks/useLanguage";
import { useSectionMotion, gsap } from "./motion";

// A checklist drawn as bars: a title, then one bar per document, the done ones in the accent.
function Sheet({ done }) {
  return (
    <div className="pp-stack__sheet">
      <i />
      {[0, 1, 2, 3].map((n) => <i key={n} className={n < done ? "is-done" : undefined} />)}
    </div>
  );
}

export default function Audience() {
  const { t, lang } = useLanguage();
  const scope = useRef(null);

  useSectionMotion(scope, () => {
    const section = scope.current;
    const enter = (el) => ({ trigger: el, start: "top 78%", toggleActions: "play none none none" });
    const one = section.querySelector(".pp-stack--one");
    if (one) {
      gsap.timeline({ scrollTrigger: enter(one) })
        .from(one.querySelector(".pp-stack__sheet"), { autoAlpha: 0, y: 40, rotate: -8, duration: 0.8, ease: "power3.out" })
        .from(one.querySelectorAll("i.is-done"), { scaleX: 0, transformOrigin: "0 50%", duration: 0.5, stagger: 0.2, ease: "power2.out" }, ">-0.2");
    }
    // The agency's pile starts as one sheet, then fans out: one guide, many people.
    const many = section.querySelector(".pp-stack--many");
    if (many) {
      gsap.timeline({ scrollTrigger: enter(many) })
        .from(many.querySelectorAll(".pp-stack__sheet"), { x: 0, rotate: -2, duration: 1.1, ease: "expo.out", stagger: { each: 0.08, from: "end" } })
        .from(many.querySelectorAll("i.is-done"), { scaleX: 0, transformOrigin: "0 50%", duration: 0.4, stagger: 0.06, ease: "power2.out" }, 0.4);
    }
    gsap.from(section.querySelectorAll(".pp-who__col h3, .pp-who__col p"), { autoAlpha: 0, y: 16, duration: 0.7, stagger: 0.1, ease: "power3.out", scrollTrigger: enter(section.querySelector(".pp-who__grid")) });
  }, [lang]);

  return (
    <section className="pp-section pp-day pp-who" ref={scope} aria-labelledby="pp-who-title">
      <div className="pp-shell">
        <h2 id="pp-who-title" className="pp-h2">{t("pp_who_h")}</h2>
        <div className="pp-who__grid">
          <article className="pp-who__col">
            <h3>{t("pp_who_you_t")}</h3>
            <p>{t("pp_who_you_d")}</p>
            <div className="pp-stack pp-stack--one" aria-hidden="true"><Sheet done={3} /></div>
          </article>
          <article className="pp-who__col">
            <h3>{t("pp_who_centre_t")}</h3>
            <p>{t("pp_who_centre_d")}</p>
            <div className="pp-stack pp-stack--many" aria-hidden="true">
              <Sheet done={4} /><Sheet done={2} /><Sheet done={3} /><Sheet done={1} />
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}
