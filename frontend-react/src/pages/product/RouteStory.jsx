import { useEffect, useId, useRef, useState } from "react";
import { useLanguage } from "../../hooks/useLanguage";
import { useSectionMotion, prefersMotion, gsap } from "./motion";

/* The story as a short film on one street: a home, a cyber café with an agent at the counter, and a government office.
   A person walks between them while a camera follows, so the story reads from the pictures alone; one plain sentence
   beside the film names each step. The street is drawn once and shared by both sections.

   The markup draws each film's last frame, so without motion (reduced motion, no script) the picture still tells the
   story's end, and every step's sentence is listed beside it. The drawings are hidden from screen readers; the
   sentences carry the story.

   The film plays in one of two ways. Where the browser can run it well, the street is built in 3D (street3d.js, loaded
   only then): the drawn street steps aside and the drawn calendar and phone stay on top. Everywhere else the drawn
   film below plays. Both keep the same beats, so the sentences light up at the same moments. */

const W = 1200;
const H = 640;
const GROUND = 500; // where the buildings stand
const WALK = 512; // where people walk, on the pavement in front of them
const SPOT = { home: 270, shop: 392, office: 892 };
const camAt = (s, cx, cy) => ({ x: W / 2 - s * cx, y: H / 2 - s * cy, scale: s });
// Where the camera looks. A phone shows a square cut of the film, so it frames tighter and pulls back further.
const CAMS = {
  wide: { home: camAt(1.7, 225, 405), shop: camAt(1.7, 480, 400), office: camAt(1.6, 920, 392), full: camAt(1, 600, 320) },
  narrow: { home: camAt(1.3, 225, 415), shop: camAt(1.3, 480, 410), office: camAt(1.25, 915, 400), full: camAt(0.55, 600, 360) },
};
const SKYLINE = [[-300, 400, 90, 100], [-180, 370, 70, 130], [0, 420, 60, 80], [250, 380, 56, 120], [300, 410, 70, 90],
  [630, 396, 60, 104], [690, 360, 48, 140], [1160, 388, 70, 112], [1240, 350, 60, 150], [1310, 410, 90, 90], [1420, 380, 70, 120]];
const LAMPS = [334, 694];
const COINS = [[500, 431], [518, 431], [509, 413]];
const MOODS = ["flat", "sad", "happy"];

/* --- People --- */

// A person: legs, arm and face are separate so they can walk, and the face shows how they feel.
function Person({ kind, x, y = WALK, flip = false, size = 1, mood = "flat", className = "", children }) {
  return (
    <g className={`pp-a pp-a--${kind} ${className}`} transform={`translate(${x} ${y})`}>
      <g transform={size === 1 ? undefined : `scale(${size})`}>
        <ellipse className="pp-a-shadow" rx="28" ry="6" />
        <g className="pp-a-facing" transform={flip ? "scale(-1 1)" : undefined}>
          {/* An empty box, even about the person's middle, so turning round flips them in place */}
          <rect x="-60" y="-150" width="120" height="150" fill="none" />
          <g className="pp-a-leg"><rect x="-9" y="-56" width="13" height="56" rx="6.5" /></g>
          <g className="pp-a-leg"><rect x="-3" y="-56" width="13" height="56" rx="6.5" /></g>
          <path className="pp-a-body" d="M-20-48V-92a20 20 0 0 1 40 0V-48z" />
          <path className="pp-a-shade" d="M-20-48V-92a20 20 0 0 1 9-16.7V-48z" />
          <circle className="pp-a-skin" cx="0" cy="-128" r="16" />
          <path className="pp-a-hair" d="M-16-130a16 16 0 0 1 32-1c-6-4-12-5-17-4c-5 1-10 3-15 5z" />
          <g className="pp-a-face">
            <circle className="pp-a-eye" cx="5" cy="-127" r="1.9" />
            <circle className="pp-a-eye" cx="11.5" cy="-127" r="1.9" />
            {MOODS.map((m) => (
              <path
                key={m}
                className={`pp-a-mouth pp-a-mouth--${m}${m === mood ? "" : " pp-hide"}`}
                d={{ flat: "M5-119h7", sad: "M4.5-117.5q4-3.5 8 0", happy: "M4-120q4.5 5 9 0" }[m]}
              />
            ))}
          </g>
          <g className="pp-a-arm"><rect x="-6" y="-102" width="12" height="48" rx="6" /><circle className="pp-a-skin" cx="0" cy="-54" r="6" /></g>
          {children}
        </g>
      </g>
    </g>
  );
}

function Badge({ kind, x, y, r = 10, className = "" }) {
  const k = r * 0.42;
  return (
    <g className={`pp-badge pp-badge--${kind} ${className}`} transform={`translate(${x} ${y})`}>
      <circle r={r} />
      {kind === "no" ? <path d={`M${-k} ${-k}L${k} ${k}M${k} ${-k}L${-k} ${k}`} /> : <path d={`M${-r * 0.46} ${r * 0.02}L${-r * 0.1} ${r * 0.38}L${r * 0.5} ${-r * 0.34}`} />}
    </g>
  );
}

function Sheet({ x, y, w = 28, h = 36, bare = false, className = "", children }) {
  return (
    <g className={`pp-sheet-g ${className}`} transform={`translate(${x} ${y})`}>
      <rect className="pp-w-paper" x={-w / 2} y={-h / 2} width={w} height={h} rx="2.5" />
      {!bare && <path className="pp-w-rule" d={`M${-w / 2 + 6} ${-h / 2 + 9}h${w - 12}M${-w / 2 + 6} ${-h / 2 + 16}h${w - 12}M${-w / 2 + 6} ${-h / 2 + 23}h${w - 18}`} />}
      {children}
    </g>
  );
}

/* --- The street --- */

function Defs({ uid }) {
  return (
    <defs>
      <linearGradient id={`${uid}-sky`} gradientUnits="userSpaceOnUse" x1="0" y1="-200" x2="0" y2={GROUND}>
        <stop className="pp-g-sky1" offset="0" />
        <stop className="pp-g-sky2" offset="1" />
      </linearGradient>
      <linearGradient id={`${uid}-road`} gradientUnits="userSpaceOnUse" x1="0" y1={GROUND + 36} x2="0" y2={H + 80}>
        <stop className="pp-g-road1" offset="0" />
        <stop className="pp-g-road2" offset="1" />
      </linearGradient>
      <radialGradient id={`${uid}-glow`}>
        <stop className="pp-g-glow0" offset="0" />
        <stop className="pp-g-glow1" offset="1" />
      </radialGradient>
      <radialGradient id={`${uid}-vig`} cx="50%" cy="45%" r="72%">
        <stop className="pp-g-vig0" offset="0.62" />
        <stop className="pp-g-vig1" offset="1" />
      </radialGradient>
    </defs>
  );
}

function Street({ uid, guide }) {
  return (
    <>
      <rect x="-700" y="-700" width="2600" height="1200" fill={`url(#${uid}-sky)`} />
      <circle className="pp-w-sun" cx="1062" cy="112" r="38" />
      <circle className="pp-w-moon" cx="160" cy="110" r="26" />
      <g className="pp-w-cloud">
        <path d="M120 170a28 28 0 0 1 54-10a22 22 0 0 1 40 16h-106a12 12 0 0 1 12-6z" />
        <path d="M760 120a24 24 0 0 1 46-8a18 18 0 0 1 34 12h-90a10 10 0 0 1 10-4z" />
        <path d="M1240 190a22 22 0 0 1 42-8a16 16 0 0 1 30 12h-82a9 9 0 0 1 10-4z" />
      </g>
      <g className="pp-w-far">{SKYLINE.map(([x, y, w, h]) => <rect key={x} x={x} y={y} width={w} height={h} rx="3" />)}</g>
      <rect className="pp-w-pave" x="-700" y={GROUND} width="2600" height="28" />
      <path className="pp-w-pavejoint" d={Array.from({ length: 52 }, (_, i) => `M${-700 + i * 52} ${GROUND}l-6 28`).join("")} />
      <rect className="pp-w-kerb" x="-700" y={GROUND + 28} width="2600" height="8" />
      <rect x="-700" y={GROUND + 36} width="2600" height="900" fill={`url(#${uid}-road)`} />
      <path className="pp-w-lane" d="M-700 596H1900" />

      {LAMPS.map((x) => (
        <g key={x} className="pp-w-lamp">
          <path className="pp-w-lamppost" d={`M${x} ${GROUND + 2}V388q0-14 14-14h4`} />
          <path className="pp-w-lamphead" d={`M${x + 8} 370h20l5 11h-30z`} />
          <ellipse className="pp-w-lampbulb" cx={x + 18} cy="383" rx="9" ry="3" />
        </g>
      ))}

      {/* Home */}
      <g className="pp-w-home">
        <rect className="pp-w-trunk" x="36" y="418" width="12" height="82" rx="5" />
        <circle className="pp-w-leaf" cx="42" cy="394" r="38" />
        <circle className="pp-w-leaf pp-w-leaf--2" cx="72" cy="424" r="25" />
        <rect className="pp-w-wall pp-w-ink" x="92" y="362" width="150" height="138" />
        <rect className="pp-w-shade" x="214" y="364" width="26" height="134" />
        <path className="pp-w-roof pp-w-ink" d="M76 366L167 290L258 366Z" />
        <path className="pp-w-roofshade" d="M167 292L255 365H167Z" />
        <rect className="pp-w-glass pp-w-ink" x="106" y="388" width="36" height="32" rx="3" />
        <path className="pp-w-frame" d="M124 388v32M106 404h36" />
        <rect className="pp-w-door pp-w-ink" x="168" y="420" width="36" height="80" rx="3" />
        <circle className="pp-w-knob" cx="197" cy="462" r="3" />
      </g>

      {/* The cyber café: the agent behind the counter, a computer, a sign with a screen and a rupee */}
      <g className={`pp-w-shop${guide ? " pp-w-shop--passed" : ""}`}>
        <rect className="pp-w-wall pp-w-ink" x="388" y="352" width="234" height="148" />
        <rect className="pp-w-inside" x="400" y="392" width="210" height="108" />
        <rect className="pp-w-sign" x="420" y="306" width="170" height="40" rx="5" />
        <rect className="pp-w-signmark" x="446" y="315" width="34" height="22" rx="3" />
        <path className="pp-w-signmark-line" d="M456 342h14" />
        <text className="pp-w-signtext" x="540" y="335" textAnchor="middle">₹</text>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <path key={i} className={i % 2 ? "pp-w-awning pp-w-awning--b" : "pp-w-awning"} d={`M${382 + i * 41} 352h41v30a20.5 10 0 0 1-41 0z`} />
        ))}
        <rect className="pp-w-roofshade" x="382" y="352" width="246" height="8" />
        <Person kind="agent" x={548} y={GROUND} flip />
        <rect className="pp-w-screen pp-w-ink" x="430" y="400" width="58" height="40" rx="3" />
        <rect className="pp-w-screenlit" x="436" y="406" width="46" height="28" rx="2" />
        <rect className="pp-w-counter pp-w-ink" x="408" y="446" width="194" height="54" />
        <rect className="pp-w-roofshade" x="410" y="448" width="190" height="6" />
        <rect className="pp-w-top pp-w-ink" x="402" y="438" width="206" height="10" rx="2" />
        {COINS.map(([cx, cy]) => (
          <g key={cx + cy} className={`pp-w-coin${guide ? " pp-hide" : " pp-s-coin"}`} transform={`translate(${cx} ${cy})`}>
            <circle r="9" /><text y="3.8" textAnchor="middle">₹</text>
          </g>
        ))}
      </g>

      {/* The government office */}
      <g className="pp-w-office">
        <path className="pp-w-pole" d="M960 246V164" />
        <path className="pp-w-flag" d="M961 166h48l-9 14 9 14h-48z" />
        <rect className="pp-w-wall pp-w-ink" x="762" y="322" width="396" height="154" />
        <path className="pp-w-wall pp-w-ink" d="M742 326L960 242L1178 326Z" />
        <path className="pp-w-roofshade" d="M960 246L1172 324H960Z" />
        <path className="pp-w-frame" d="M800 318L960 258L1120 318" />
        <rect className="pp-w-band pp-w-ink" x="750" y="322" width="420" height="14" />
        {[786, 836, 886, 1012, 1062, 1112].map((x) => (
          <g key={x}>
            <rect className="pp-w-pillar pp-w-ink" x={x} y="336" width="22" height="138" />
            <rect className="pp-w-roofshade" x={x + 14} y="345" width="7" height="128" />
            <rect className="pp-w-pillarcap pp-w-ink" x={x - 4} y="336" width="30" height="8" />
          </g>
        ))}
        <path className="pp-w-doorway" d="M926 476V384a34 34 0 0 1 68 0V476z" />
        <Person kind="officer" x={960} y={476} flip size={0.86} />
        <rect className="pp-w-step pp-w-ink" x="746" y="474" width="428" height="12" />
        <rect className="pp-w-step pp-w-ink" x="730" y="486" width="460" height="14" />
      </g>
    </>
  );
}

// The film's frame: the camera group holds the street, and above it the night's shade with the lights that shine
// through it (the home's window, the street lamps). Overlays (calendar, phone) sit above all, fixed to the frame.
function Film({ uid, children, overlay }) {
  return (
    <div className="pp-film__stage">
      <svg className="pp-film__svg" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
        <Defs uid={uid} />
        <g className="pp-cam">
          <g className="pp-shake">
            {children}
            <rect className="pp-w-night" x="-700" y="-700" width="2600" height="2000" />
            <rect className="pp-w-lit" x="108" y="390" width="32" height="28" />
            {LAMPS.map((x) => <circle key={x} className="pp-w-glow" cx={x + 18} cy="392" r="78" fill={`url(#${uid}-glow)`} />)}
          </g>
        </g>
        {overlay}
        <rect className="pp-w-vignette" x="0" y="0" width={W} height={H} fill={`url(#${uid}-vig)`} />
      </svg>
    </div>
  );
}

/* --- Today --- */

const BACK = `M880 552C700 596 470 596 300 552`;

function GuessFilm({ uid }) {
  return (
    <Film
      uid={uid}
      overlay={
        /* Days go by */
        <g className="pp-w-calendar" transform="translate(600 132)">
          <rect className="pp-w-cal" x="-112" y="-84" width="224" height="176" rx="14" />
          <path className="pp-w-calband" d="M-112-48V-70a14 14 0 0 1 14-14h196a14 14 0 0 1 14 14v22z" />
          <path className="pp-w-calring" d="M-60-96v22M60-96v22" />
          {Array.from({ length: 14 }, (_, i) => (
            <rect key={i} className="pp-w-day" x={-95 + (i % 7) * 28} y={-36 + Math.floor(i / 7) * 30} width="22" height="22" rx="4" />
          ))}
          {[2, 6, 11].map((i) => {
            const x = -95 + (i % 7) * 28 + 11;
            const y = -36 + Math.floor(i / 7) * 30 + 11;
            return <path key={i} className="pp-w-dayx" transform={`translate(${x} ${y})`} d="M-8-8L8 8M8-8L-8 8" />;
          })}
          <rect className="pp-w-calbar" x="-95" y="30" width="190" height="10" rx="5" />
        </g>
      }
    >
      <Street uid={uid} />
      <mask id={`${uid}-back`} maskUnits="userSpaceOnUse" x="-700" y="-700" width="2600" height="2000">
        <path className="pp-w-backreveal" d={BACK} stroke="white" strokeWidth="16" fill="none" pathLength="1" />
      </mask>
      <path className="pp-w-backpath" d={BACK} mask={`url(#${uid}-back)`} />
      <path className="pp-w-backpath pp-w-backhead" d="M318 540L300 552L318 566" />

      {/* Which papers? */}
      <g className="pp-w-think pp-hide">
        <circle className="pp-w-bubble" cx="294" cy="350" r="6" />
        <circle className="pp-w-bubble" cx="308" cy="326" r="10" />
        <path className="pp-w-bubble" d="M320 310c-30 0-42-26-28-44c-8-26 22-44 44-30c14-22 56-18 64 6c28-4 44 24 30 44c10 22-12 40-34 32c-14 18-54 16-62-2c-6 0-10-2-14-6z" />
        {[[336, 268], [372, 262], [404, 278]].map(([x, y]) => (
          <Sheet key={x} x={x} y={y} w={24} h={30} bare className="pp-w-mini">
            <text className="pp-w-q" x="0" y="8" textAnchor="middle">?</text>
          </Sheet>
        ))}
      </g>

      {/* The agent's guess */}
      <g className="pp-w-say pp-hide">
        <path className="pp-w-bubble" d="M574 268h104a10 10 0 0 1 10 10v52a10 10 0 0 1-10 10h-74l-22 20v-20h-8a10 10 0 0 1-10-10v-52a10 10 0 0 1 10-10z" />
        <Sheet x={606} y={304} w={26} h={34} />
        <text className="pp-w-q pp-w-q--big" x="652" y="320" textAnchor="middle">?</text>
      </g>

      <Person kind="you" x={SPOT.home} mood="sad" className="pp-you">
        <g className="pp-prop-paper">
          <Sheet x={27} y={-70} w={26} h={34} />
          <Badge kind="no" x={38} y={-56} r={9} className="pp-prop-reject" />
        </g>
      </Person>

      {/* The office's answer: a red stamp on the paper */}
      <g className="pp-w-stamp pp-w-stamp--no pp-hide" transform="translate(927 405)">
        <circle r="34" />
        <path d="M-14-14L14 14M14-14L-14 14" />
      </g>
    </Film>
  );
}

/* --- With the guide --- */

const PHONE_ROWS = [-98, -38, 22, 82];

function GuideFilm({ uid }) {
  return (
    <Film
      uid={uid}
      overlay={
        /* The guide on a phone: every paper on the list, ticked one by one */
        <g className="pp-w-phone pp-hide" transform="translate(600 330)">
          <rect className="pp-w-phoneshadow" x="-112" y="-206" width="244" height="452" rx="32" />
          <rect className="pp-w-phonebody" x="-122" y="-226" width="244" height="452" rx="32" />
          <rect className="pp-w-phonescreen" x="-108" y="-204" width="216" height="408" rx="18" />
          <rect className="pp-w-phonebar" x="-108" y="-204" width="216" height="62" rx="18" />
          <rect className="pp-w-phonemark" x="-90" y="-188" width="30" height="30" rx="7" />
          <text className="pp-w-phonemarktext" x="-75" y="-167" textAnchor="middle">GG</text>
          <rect className="pp-w-phonetitle" x="-48" y="-180" width="96" height="12" rx="6" />
          {PHONE_ROWS.map((y) => (
            <g key={y} className="pp-w-row">
              <rect className="pp-w-box" x="-88" y={y} width="34" height="34" rx="8" />
              <rect className="pp-w-rowline" x="-40" y={y + 6} width="120" height="10" rx="5" />
              <rect className="pp-w-rowline pp-w-rowline--2" x="-40" y={y + 22} width="78" height="7" rx="3.5" />
              <path className="pp-w-tick" d={`M-80 ${y + 17}l7 8 14-16`} pathLength="1" />
            </g>
          ))}
          <rect className="pp-w-phonetrack" x="-88" y="140" width="176" height="14" rx="7" />
          <rect className="pp-w-phonefill" x="-88" y="140" width="176" height="14" rx="7" />
        </g>
      }
    >
      <Street uid={uid} guide />
      <path className="pp-w-gopath" d="M300 552H880" pathLength="1" />
      <Badge kind="no" x={505} y={296} r={18} className="pp-w-skip" />

      {[0, 1, 2, 3].map((i) => (
        <Sheet key={i} x={124} y={404} w={26} h={34} className="pp-w-fly pp-hide">
          <Badge kind="yes" x={10} y={13} r={8} />
        </Sheet>
      ))}

      <Person kind="you" x={SPOT.office} mood="happy" className="pp-you">
        <g className="pp-prop-phone pp-hide"><rect x="14" y="-84" width="18" height="32" rx="4" /><rect className="pp-prop-phonelit" x="17" y="-80" width="12" height="22" rx="2" /></g>
        <g className="pp-prop-folder">
          <path className="pp-w-folder" d="M10-50V-84h12l4 5h16v29z" />
          <Badge kind="yes" x={40} y={-54} r={9} className="pp-prop-done" />
        </g>
      </Person>

      <g className="pp-w-stamp pp-w-stamp--yes pp-hide" transform="translate(930 410)">
        <circle r="34" />
        <path d="M-16 0L-5 11L16-12" />
      </g>
      <g className="pp-w-rays pp-hide" transform="translate(900 250)">
        {Array.from({ length: 10 }, (_, i) => <path key={i} transform={`rotate(${i * 36})`} d="M0-62v-20" />)}
      </g>
      <g className="pp-w-cert" transform="translate(900 250)">
        <rect className="pp-w-paper" x="-46" y="-34" width="92" height="68" rx="4" />
        <path className="pp-w-rule" d="M-34-18h52M-34-6h40M-34 6h46" />
        <circle className="pp-w-seal" cx="26" cy="16" r="11" />
        <path className="pp-w-seal" d="M20 25l-4 14 10-6 10 6-4-14" />
        <Badge kind="yes" x={44} y={-32} r={15} />
      </g>
    </Film>
  );
}

/* --- Motion --- */

// One person's walk: across the street, turned the way they go, the legs opening and closing with each stride, the arm
// swinging and the body bobbing. Every swing ends where it began (an even number of halves), so a walk leaves the
// person standing, and scrolling back leaves them standing too.
function walk(tl, person, to, at, dur, face = 1) {
  const facing = person.querySelector(".pp-a-facing");
  const [legA, legB] = person.querySelectorAll(".pp-a-leg");
  const arm = person.querySelector(".pp-a-arm");
  const halves = 2 * Math.max(1, Math.round(dur / 0.4));
  const swing = { duration: dur / halves, repeat: halves - 1, yoyo: true, ease: "sine.inOut" };
  const hip = { ...swing, transformOrigin: "50% 0%" };
  tl.set(facing, { scaleX: face, transformOrigin: "50% 50%" }, at)
    .to(person, { x: to, duration: dur, ease: "none" }, at)
    .to(legA, { rotation: 22, ...hip }, at)
    .to(legB, { rotation: -22, ...hip }, at)
    .to(arm, { rotation: -18, ...hip }, at)
    .to(facing, { y: -4, ...swing }, at);
}

function feel(tl, person, mood, at) {
  MOODS.forEach((m) => tl.set(person.querySelector(`.pp-a-mouth--${m}`), { autoAlpha: m === mood ? 1 : 0 }, at));
}

// The step sentences: on a wide screen the current one is lit and the rest are dimmed; on a phone only the current
// one shows, in the same place.
function stepper(tl, section, wide) {
  const items = gsap.utils.toArray(".pp-film__step", section);
  const off = wide ? { opacity: 0.3 } : { autoAlpha: 0 };
  const on = wide ? { opacity: 1 } : { autoAlpha: 1 };
  tl.set(items, { ...off, immediateRender: true }, 0).set(items[0], { ...on, immediateRender: true }, 0);
  return (i, at) => {
    items.forEach((item, j) => {
      if (j === i) tl.to(item, { ...on, duration: 0.3 }, at);
      else if (j === i - 1) tl.to(item, { ...off, duration: 0.3 }, at);
    });
  };
}

// One pinned, scrubbed timeline per film. In the drawn film the camera is a plain { x, y, scale } that the timeline
// moves and that is written to the street on every frame; the far skyline and the clouds follow it part of the way, so
// the street has depth as the camera moves. The 3D film (`film`) has its own camera, and the timeline only tells it to
// draw again. `undo` puts the markup's still frame back.
function filmTimeline(section, length, start, film) {
  section.classList.add("is-live");
  const els = ["pp-cam", "pp-w-far", "pp-w-cloud"].map((c) => section.querySelector(`.${c}`));
  const [camEl, far, clouds] = els;
  const cam = { ...start };
  const render = film ? film.invalidate : () => {
    const shift = (W / 2 - cam.x) / cam.scale - W / 2;
    camEl.setAttribute("transform", `translate(${cam.x} ${cam.y}) scale(${cam.scale})`);
    far.setAttribute("transform", `translate(${shift * 0.45} 0)`);
    clouds.setAttribute("transform", `translate(${shift * 0.7} 0)`);
  };
  render();
  // The film and its sentences must be whole on screen while the section is held. Where the heading above them leaves
  // too little room (a small laptop, a small phone, a long Hindi heading), the section is held that much higher: the
  // heading slides up under the site's bar and the film stays whole. Measured again whenever the window changes.
  const grid = section.querySelector(".pp-film__grid");
  const holdAt = () => {
    // On a phone the site's "back to top" button sits in the bottom corner, so the sentence ends above it.
    const below = window.innerWidth < 900 ? 72 : 16;
    const over = Math.ceil(grid.getBoundingClientRect().bottom - section.getBoundingClientRect().top + below - window.innerHeight);
    return over > 0 ? `top+=${over} top` : "top top";
  };
  const tl = gsap.timeline({
    defaults: { ease: "power2.inOut" },
    onUpdate: render,
    scrollTrigger: { trigger: section, start: holdAt, end: `+=${length}%`, pin: true, scrub: 0.4, anticipatePin: 1 },
  });
  const undo = () => {
    section.classList.remove("is-live");
    if (film) film.dispose();
    else els.forEach((el) => el.removeAttribute("transform"));
  };
  return { tl, cam, undo };
}

function playGuess(section, wide, street3d) {
  const $ = (s) => section.querySelector(s);
  const $$ = (s) => gsap.utils.toArray(s, section);
  const cams = wide ? CAMS.wide : CAMS.narrow;
  const you = $(".pp-you");
  const film = street3d ? street3d.mount($(".pp-film__stage"), section, "guess", { wide }) : null;
  const { tl, cam, undo } = filmTimeline(section, wide ? 280 : 250, cams.home, film);
  const step = stepper(tl, section, wide);
  const first = { immediateRender: true };
  step(1, 2.5);
  step(2, 6.2);
  step(3, 11.9);

  // 4, in both films. Again, and again: the calendar drops in and three days are crossed off.
  tl.set($$(".pp-w-dayx"), { autoAlpha: 0, scale: 0.2, transformOrigin: "50% 50%", ...first }, 0)
    .fromTo($(".pp-w-calendar"), { autoAlpha: 0, y: 92, scale: 0.8, transformOrigin: "50% 0%" }, { autoAlpha: 1, y: 132, scale: 1, duration: 0.5, ease: "back.out(1.6)" }, 12.0);
  $$(".pp-w-dayx").forEach((x, k) => tl.to(x, { autoAlpha: 1, scale: 1, duration: 0.25, ease: "back.out(3)" }, 12.95 + k * 1.2));

  // The 3D street plays the rest; below is the drawn film.
  if (film) {
    film.play(tl);
    return undo;
  }

  tl.set(you, { x: SPOT.home, ...first }, 0)
    .set($$(".pp-s-coin"), { autoAlpha: 0, ...first }, 0)
    .set($(".pp-prop-reject"), { autoAlpha: 0, scale: 0.2, transformOrigin: "50% 50%", ...first }, 0)
    .set($(".pp-w-backreveal"), { strokeDasharray: 1, strokeDashoffset: 1, ...first }, 0)
    .set($(".pp-w-backhead"), { autoAlpha: 0, ...first }, 0)
    .set(you.querySelector(".pp-a-mouth--flat"), { autoAlpha: 1, ...first }, 0)
    .set(you.querySelector(".pp-a-mouth--sad"), { autoAlpha: 0, ...first }, 0);

  // 1. Which papers? Nobody says.
  tl.fromTo($(".pp-w-think"), { autoAlpha: 0, scale: 0.3, transformOrigin: "0% 100%" }, { autoAlpha: 1, scale: 1, duration: 0.6, ease: "back.out(1.7)" }, 0.3)
    .from($$(".pp-w-mini"), { autoAlpha: 0, y: "+=18", rotation: -14, transformOrigin: "50% 50%", stagger: 0.16, duration: 0.45, ease: "back.out(2)" }, 0.6)
    .to($$(".pp-w-mini"), { rotation: 8, duration: 0.25, yoyo: true, repeat: 3, ease: "sine.inOut", stagger: 0.05 }, 1.4)
    .to($(".pp-w-think"), { autoAlpha: 0, scale: 0.8, duration: 0.3 }, 2.4);

  // 2. Pay an agent to ask.
  walk(tl, you, SPOT.shop, 2.6, 1.4);
  tl.to(cam, { ...cams.shop, duration: 1.4, ease: "power1.inOut" }, 2.6);
  // (A coin shows only from its throw; its start pose stays hidden before then, scrolling either way.)
  $$(".pp-s-coin").forEach((coin, i) => {
    const [cx, cy] = COINS[i];
    const at = 4.1 + i * 0.22;
    tl.set(coin, { autoAlpha: 1 }, at).fromTo(coin, { x: 420, y: 452, rotation: -180 }, {
      motionPath: { path: [{ x: (420 + cx) / 2, y: 372 - i * 8 }, { x: cx, y: cy }], curviness: 1.3 },
      rotation: 0,
      duration: 0.55,
      ease: "power1.inOut",
      immediateRender: false,
    }, at);
  });
  tl.fromTo($(".pp-w-say"), { autoAlpha: 0, scale: 0.3, transformOrigin: "0% 100%" }, { autoAlpha: 1, scale: 1, duration: 0.45, ease: "back.out(2)" }, 4.9)
    .fromTo($(".pp-w-say .pp-w-q--big"), { rotation: -20, transformOrigin: "50% 80%" }, { rotation: 20, duration: 0.2, yoyo: true, repeat: 3, ease: "sine.inOut" }, 5.3)
    .to($(".pp-w-say"), { autoAlpha: 0, duration: 0.3 }, 6.1);

  // 3. At the office one paper is missing: a red stamp, a sad face, and the walk home.
  walk(tl, you, SPOT.office, 6.3, 1.6);
  tl.to(cam, { ...cams.office, duration: 1.6, ease: "power1.inOut" }, 6.3)
    .to($(".pp-you .pp-prop-paper"), { x: 8, y: -26, duration: 0.3 }, 8.0)
    .fromTo($(".pp-w-stamp"), { autoAlpha: 0, scale: 3.2, rotation: -20, transformOrigin: "50% 50%" }, { autoAlpha: 1, scale: 1, rotation: 0, duration: 0.28, ease: "power4.in" }, 8.4)
    .fromTo($(".pp-shake"), { x: 0 }, { x: 7, duration: 0.04, yoyo: true, repeat: 7, ease: "none" }, 8.68)
    .to($(".pp-w-stamp"), { autoAlpha: 0, scale: 0.4, duration: 0.25 }, 9.1)
    .to($(".pp-prop-reject"), { autoAlpha: 1, scale: 1, duration: 0.25, ease: "back.out(3)" }, 9.15)
    .to($(".pp-you .pp-prop-paper"), { x: 0, y: 0, duration: 0.3 }, 9.3);
  feel(tl, you, "sad", 9.15);
  walk(tl, you, SPOT.home, 9.7, 2.0, -1);
  tl.to(cam, { ...cams.full, duration: 1.6, ease: "power1.inOut" }, 9.7)
    .to($(".pp-w-backreveal"), { strokeDashoffset: 0, duration: 2.0, ease: "none" }, 9.7)
    .to($(".pp-w-backhead"), { autoAlpha: 1, duration: 0.2 }, 11.5);

  // 4. Again, and again: days and nights go by while the trips repeat.
  const night = $(".pp-w-night");
  const sun = $(".pp-w-sun");
  const moon = $(".pp-w-moon");
  const lights = $$(".pp-w-lit, .pp-w-glow");
  [0, 1, 2].forEach((k) => {
    const at = 12.5 + k * 1.2;
    tl.to(night, { opacity: 0.62, duration: 0.45, ease: "sine.inOut" }, at)
      .to(sun, { y: 260, duration: 0.45, ease: "sine.in" }, at)
      .to(moon, { autoAlpha: 1, y: -10, duration: 0.45 }, at)
      .to(lights, { opacity: 1, duration: 0.3 }, at + 0.15)
      .to(night, { opacity: 0, duration: 0.45, ease: "sine.inOut" }, at + 0.7)
      .to(sun, { y: 0, duration: 0.45, ease: "sine.out" }, at + 0.7)
      .to(moon, { autoAlpha: 0, y: 0, duration: 0.45 }, at + 0.7)
      .to(lights, { opacity: 0, duration: 0.3 }, at + 0.7);
  });
  walk(tl, you, SPOT.office, 12.5, 1.4);
  walk(tl, you, SPOT.home, 14.0, 1.4, -1);
  tl.set(you.querySelector(".pp-a-facing"), { scaleX: 1 }, 15.5).to({}, { duration: 0.8 }, 15.5);
  return undo;
}

function playGuide(section, wide, street3d) {
  const $ = (s) => section.querySelector(s);
  const $$ = (s) => gsap.utils.toArray(s, section);
  const cams = wide ? CAMS.wide : CAMS.narrow;
  const you = $(".pp-you");
  const film = street3d ? street3d.mount($(".pp-film__stage"), section, "guide", { wide }) : null;
  const { tl, cam, undo } = filmTimeline(section, wide ? 250 : 220, cams.home, film);
  const step = stepper(tl, section, wide);
  const first = { immediateRender: true };
  step(1, 4.0);
  step(2, 6.4);

  // The pale veil of the old way closes into the film, where the guide opens.
  if (wide) {
    const box = $(".pp-film__stage").getBoundingClientRect();
    const frame = section.getBoundingClientRect();
    const at = `${(((box.left + box.width / 2 - frame.left) / frame.width) * 100).toFixed(1)}% ${(((box.top + box.height / 2 - frame.top) / frame.height) * 100).toFixed(1)}%`;
    tl.fromTo($(".pp-replace__veil"), { clipPath: `circle(150% at ${at})` }, { clipPath: `circle(0% at ${at})`, duration: 1.0, ease: "power2.inOut" }, 0);
  }

  // 1, in both films. Open the guide: the phone fills the frame and every paper on the list is ticked.
  tl.set($$(".pp-w-tick"), { strokeDasharray: 1, strokeDashoffset: 1, ...first }, 0)
    .set($(".pp-w-phonefill"), { scaleX: 0, transformOrigin: "0% 50%", ...first }, 0)
    .fromTo($(".pp-w-phone"), { autoAlpha: 0, scale: 0.2, y: 550, rotation: -12, transformOrigin: "50% 50%" }, { autoAlpha: 1, scale: 1, y: 330, rotation: 0, duration: 0.8, ease: "back.out(1.3)" }, 0.9)
    .from($$(".pp-w-row"), { autoAlpha: 0, x: -24, stagger: 0.14, duration: 0.35, ease: "power2.out" }, 1.5)
    .to($$(".pp-w-tick"), { strokeDashoffset: 0, stagger: 0.32, duration: 0.25, ease: "none" }, 2.0)
    .fromTo($$(".pp-w-box"), { scale: 1 }, { scale: 1.15, transformOrigin: "50% 50%", yoyo: true, repeat: 1, stagger: 0.32, duration: 0.12 }, 2.0)
    .to($(".pp-w-phonefill"), { scaleX: 1, duration: 1.3, ease: "none" }, 2.0)
    .to($(".pp-w-phone"), { autoAlpha: 0, scale: 0.25, y: 530, duration: 0.45, ease: "power2.in" }, 3.7);

  // The 3D street plays the rest; below is the drawn film.
  if (film) {
    film.play(tl);
    return undo;
  }

  tl.set(you, { x: SPOT.home, ...first }, 0)
    .set($(".pp-prop-phone"), { autoAlpha: 1, ...first }, 0)
    .set($(".pp-prop-folder"), { autoAlpha: 0, ...first }, 0)
    .set($(".pp-prop-done"), { autoAlpha: 0, scale: 0.2, transformOrigin: "50% 50%", ...first }, 0)
    .set($(".pp-w-gopath"), { strokeDasharray: 1, strokeDashoffset: 1, ...first }, 0)
    .set($(".pp-w-shop"), { opacity: 1, ...first }, 0)
    .set($(".pp-w-skip"), { autoAlpha: 0, scale: 0.2, transformOrigin: "50% 50%", ...first }, 0)
    .set($(".pp-w-cert"), { autoAlpha: 0, ...first }, 0)
    .set(you.querySelector(".pp-a-mouth--flat"), { autoAlpha: 1, ...first }, 0)
    .set(you.querySelector(".pp-a-mouth--happy"), { autoAlpha: 0, ...first }, 0);
  feel(tl, you, "happy", 3.9);

  // 2. Every paper ready at home: they fly from the house into the folder, each ticked.
  tl.to($(".pp-prop-phone"), { autoAlpha: 0, duration: 0.2 }, 4.0)
    .to($(".pp-prop-folder"), { autoAlpha: 1, duration: 0.2 }, 4.1);
  $$(".pp-w-fly").forEach((sheet, i) => {
    const at = 4.3 + i * 0.35;
    tl.set(sheet, { autoAlpha: 1 }, at).fromTo(sheet, { x: 124, y: 404, rotation: -30, scale: 0.6 }, {
      motionPath: { path: [{ x: 200, y: 300 - i * 10 }, { x: 302, y: 444 }], curviness: 1.4 },
      rotation: 0,
      scale: 1,
      duration: 0.6,
      ease: "power1.inOut",
      immediateRender: false,
    }, at).to(sheet, { autoAlpha: 0, scale: 0.4, duration: 0.15 }, at + 0.6);
  });
  tl.to($(".pp-prop-done"), { autoAlpha: 1, scale: 1, duration: 0.3, ease: "back.out(3)" }, 6.0);

  // 3. Go once: one straight walk past the agent's shop, a green stamp, and the certificate.
  tl.to(cam, { ...cams.full, duration: 1.0, ease: "power1.inOut" }, 6.4)
    .to($(".pp-w-gopath"), { strokeDashoffset: 0, duration: 2.0, ease: "none" }, 6.9);
  walk(tl, you, SPOT.office, 6.9, 2.0);
  tl.to($(".pp-w-shop"), { opacity: 0.35, duration: 0.5 }, 7.3)
    .to($(".pp-w-skip"), { autoAlpha: 1, scale: 1, duration: 0.3, ease: "back.out(3)" }, 7.6)
    .to(cam, { ...cams.office, duration: 0.7, ease: "power1.inOut" }, 8.9)
    .to($(".pp-prop-folder"), { x: 8, y: -22, duration: 0.3 }, 9.5)
    .fromTo($(".pp-w-stamp"), { autoAlpha: 0, scale: 3.2, rotation: 20, transformOrigin: "50% 50%" }, { autoAlpha: 1, scale: 1, rotation: 0, duration: 0.28, ease: "power4.in" }, 9.8)
    .fromTo($(".pp-shake"), { x: 0 }, { x: 5, duration: 0.04, yoyo: true, repeat: 5, ease: "none" }, 10.08)
    .to($(".pp-w-stamp"), { autoAlpha: 0, duration: 0.25 }, 10.4)
    .to($(".pp-prop-folder"), { x: 0, y: 0, duration: 0.3 }, 10.4)
    .fromTo($(".pp-w-cert"), { autoAlpha: 0, y: 330, scale: 0.4, transformOrigin: "50% 50%" }, { autoAlpha: 1, y: 250, scale: 1, duration: 0.6, ease: "back.out(1.6)" }, 10.6)
    .fromTo($(".pp-w-rays"), { autoAlpha: 0, scale: 0.4, transformOrigin: "50% 50%" }, { autoAlpha: 1, scale: 0.7, duration: 0.15, ease: "none" }, 11.0)
    .to($(".pp-w-rays"), { autoAlpha: 0, scale: 1.4, duration: 0.55, ease: "power2.out" }, 11.15)
    .to(you, { y: WALK - 34, duration: 0.18, yoyo: true, repeat: 3, ease: "power2.out" }, 11.0)
    .to({}, { duration: 0.8 });
  return undo;
}

/* --- Where the 3D street runs --- */

// WebGL 2 on a real graphics chip, and not a small phone or a visitor who asked to save data.
function can3d() {
  const { deviceMemory, hardwareConcurrency, connection } = navigator;
  if ((deviceMemory && deviceMemory < 4) || (hardwareConcurrency && hardwareConcurrency < 4) || connection?.saveData) return false;
  try {
    const gl = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true });
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return Boolean(gl);
  } catch {
    return false;
  }
}

// Loads the 3D street (three.js, in a file of its own) only where it will run well and motion is allowed, and swaps it
// in for the drawn film. Building a street stops the page for a moment, so it is done ahead of time and out of sight:
// once the hero's opening motion is over, while the browser is idle, while this film is off screen, and between
// scrolls. Until then, and everywhere else, the drawn film plays.
function useStreet3d(scope) {
  const [street3d, setStreet3d] = useState(null);
  useEffect(() => {
    const section = scope.current;
    if (!section || !prefersMotion() || !can3d()) return undefined;
    const stage = section.querySelector(".pp-film__stage") || section;
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1));
    let live = true;
    let mod = null;
    let inView = true;
    let lastScroll = 0;
    let timer = 0;
    const onScroll = () => { lastScroll = performance.now(); };
    const view = new IntersectionObserver((entries) => { inView = entries.some((entry) => entry.isIntersecting); });
    const stop = () => {
      live = false;
      clearTimeout(timer);
      view.disconnect();
      window.removeEventListener("scroll", onScroll);
    };
    const quiet = () => mod && !inView && performance.now() - lastScroll > 400;
    const trySwap = () => {
      if (!live) return;
      if (!quiet()) {
        timer = setTimeout(trySwap, 300);
        return;
      }
      idle(() => {
        if (!live) return;
        if (!quiet()) trySwap();
        else {
          stop();
          setStreet3d(mod);
        }
      }, { timeout: 1000 });
    };
    view.observe(stage);
    window.addEventListener("scroll", onScroll, { passive: true });
    // The 3D file is large, and running it for the first time holds the page for a moment; so it is fetched and run
    // only in a quiet moment too, never while the page is being scrolled.
    const load = () => {
      if (!live) return;
      if (performance.now() - lastScroll < 400) {
        timer = setTimeout(load, 300);
        return;
      }
      idle(() => {
        if (!live) return;
        import("./street3d").then((loaded) => { mod = loaded; }, stop);
        trySwap();
      }, { timeout: 1000 });
    };
    timer = setTimeout(load, 3000);
    return stop;
  }, [scope]);
  return street3d;
}

// The site's theme, read from the root element the header sets it on. The 3D street takes its paint from the theme's
// tokens when it is built, so it is built again when the theme changes.
function useTheme() {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || "");
  useEffect(() => {
    const root = document.documentElement;
    const watcher = new MutationObserver(() => setTheme(root.dataset.theme || ""));
    watcher.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    return () => watcher.disconnect();
  }, []);
  return theme;
}

/* --- The two sections --- */

function Steps({ t, keys, wasKeys }) {
  return (
    <ol className="pp-film__steps">
      {keys.map((key, i) => (
        <li className="pp-film__step" key={key}>
          <span className="pp-film__n" aria-hidden="true">{i + 1}</span>
          <div>
            <p>{t(key)}</p>
            {wasKeys && (
              <p className="pp-film__no">
                <span className="pp-film__nolabel">{t("pp_no_more")}</span> <s>{t(wasKeys[i])}</s>
              </p>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

// Today: the papers nobody lists, the agent's fee, the paper the office sends back, and the trips that follow.
export function TheGuess() {
  const { t, lang } = useLanguage();
  const scope = useRef(null);
  const uid = useId().replace(/:/g, "");

  const street3d = useStreet3d(scope);
  const theme = useTheme();

  useSectionMotion(scope, ({ wide }) => playGuess(scope.current, wide, street3d), [lang, street3d, street3d && theme]);

  return (
    <section className="pp-section pp-night pp-film pp-film--guess pp-problem" ref={scope} aria-labelledby="pp-guess-title">
      <div className="pp-shell">
        <h2 id="pp-guess-title" className="pp-h2">{t("pp_problem_h")}</h2>
        <div className="pp-film__grid">
          <Steps t={t} keys={["pp_guess_1", "pp_guess_2", "pp_guess_3", "pp_guess_4"]} />
          <GuessFilm uid={uid} />
        </div>
      </div>
    </section>
  );
}

// With the guide: open it, get every paper ready at home, go once. Each step names the old trouble it ends.
export function TheCut() {
  const { t, lang } = useLanguage();
  const scope = useRef(null);
  const uid = useId().replace(/:/g, "");

  const street3d = useStreet3d(scope);
  const theme = useTheme();

  useSectionMotion(scope, ({ wide }) => playGuide(scope.current, wide, street3d), [lang, street3d, street3d && theme]);

  return (
    <section className="pp-section pp-day pp-film pp-film--guide pp-replace" ref={scope} aria-labelledby="pp-cut-title">
      <div className="pp-replace__veil" aria-hidden="true" />
      <div className="pp-shell">
        <div className="pp-film__head">
          <h2 id="pp-cut-title" className="pp-h2">{t("pp_replace_h")}</h2>
          <p className="pp-lead">{t("pp_replace_p")}</p>
        </div>
        <div className="pp-film__grid">
          <Steps t={t} keys={["pp_cut_1", "pp_cut_2", "pp_cut_3"]} wasKeys={["pp_was_1", "pp_was_2", "pp_was_3"]} />
          <GuideFilm uid={uid} />
        </div>
      </div>
    </section>
  );
}
