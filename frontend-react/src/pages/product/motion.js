import { useLayoutEffect, useRef } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { MotionPathPlugin } from "gsap/MotionPathPlugin";

gsap.registerPlugin(ScrollTrigger, MotionPathPlugin);

// A section rebuilds its motion when its data arrives (the service list, the language), which puts its triggers last in
// ScrollTrigger's list. ScrollTrigger measures in list order, so a pin rebuilt late would leave every section below it
// starting too early. With refreshPriority set, ScrollTrigger sorts its list into page order before each refresh.
ScrollTrigger.defaults({ refreshPriority: 0 });

// Motion runs only in a real browser and only when the visitor has not asked for reduced motion. The page's CSS
// already draws every section in its finished state, so with reduced motion, without script, or if this fails,
// nothing is hidden: the motion only plays the story into that finished state.
export const QUERIES = {
  wide: "(min-width: 900px) and (prefers-reduced-motion: no-preference)",
  narrow: "(max-width: 899.98px) and (prefers-reduced-motion: no-preference)",
};

function canAnimate() {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && import.meta.env.MODE !== "test";
}

// Sets up one section's motion inside its own scope; everything it made is undone when the section leaves or the
// screen crosses a breakpoint. `setup` gets { wide, narrow } and may return a cleanup function.
export function useSectionMotion(scope, setup, deps = []) {
  const built = useRef(false);
  useLayoutEffect(() => {
    if (!canAnimate() || !scope.current) return undefined;
    const mm = gsap.matchMedia(scope.current);
    mm.add(QUERIES, (context) => setup(context.conditions, scope.current));
    // A rebuild after the first one measures the page again, so the sections below it keep their places.
    if (built.current) queueRefresh();
    built.current = true;
    return () => mm.revert();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

export function prefersMotion() {
  return canAnimate() && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// Pinned sections measure the page once; call this when its height changes (fonts, the service list).
export function refreshMotion() {
  if (canAnimate()) ScrollTrigger.refresh();
}

// Several sections can rebuild in one render (a language switch); they share one refresh on the next frame.
let queued = false;
function queueRefresh() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; refreshMotion(); });
}

export { gsap, ScrollTrigger };
