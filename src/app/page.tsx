"use client";

import { useRef, useState, useEffect, useMemo } from "react";
import { motion, AnimatePresence, MotionConfig, animate, useScroll, useTransform, useInView, useMotionValue, useMotionValueEvent, useReducedMotion, useSpring, type MotionValue, type Variants } from "framer-motion";
import { CountUp, Depth, Letters, Magnetic, Marker, Marquee, Parallax, PopIn, RevealHeading, STAGGER, ScrollProgress, Tilt, Words, usePointerParallax } from "@/components/motion";
import { MOODS, LOAN_DAYS, TILLNITE_URL, bookUrl, isReady, moodUrl, shelfStats, useTillniteShelf, type MoodKey, type ShelfData, type ShelfStats } from "@/lib/tillnite";
import { LOGBOOK_URL, postUrl, useLogbookFeed, type LogbookData } from "@/lib/logbook";
import type { LiveState, LiveStatus } from "@/lib/liveSync";

// Brand colors
const C = {
  bg: "#FFFBF3",
  lime: "#CEEF32",
  pink: "#FF78E5",
  red: "#FF2D01",
  blue: "#0395FF",
  ink: "#1a1a1a",
  paper: "#FFFFFF",
};

// Public SVG asset paths (decorative)
const ICONS = ["/1.svg", "/2.svg", "/3.svg", "/4.svg", "/5.svg", "/6.svg", "/7.svg", "/8.svg", "/9.svg", "/10.svg"];
const PROFILE = "/profile.svg";

/* =========================================================
   EYE CURSOR — a medium eye icon that follows the mouse,
   the pupil glances toward the movement direction
========================================================= */
function EyeCursor() {
  const x = useMotionValue(-100);
  const y = useMotionValue(-100);
  const sx = useSpring(x, { stiffness: 500, damping: 40, mass: 0.4 });
  const sy = useSpring(y, { stiffness: 500, damping: 40, mass: 0.4 });
  const [enabled, setEnabled] = useState(false);
  const [pupil, setPupil] = useState({ dx: 0, dy: 0 });
  const [blink, setBlink] = useState(false);
  const last = useRef({ x: 0, y: 0, t: 0 });

  useEffect(() => {
    // Only on devices with a real pointer (skip touch screens)
    if (!window.matchMedia("(pointer: fine)").matches) return;
    setEnabled(true);
    document.documentElement.classList.add("eye-cursor-on");

    const onMove = (e: MouseEvent) => {
      x.set(e.clientX);
      y.set(e.clientY);
      // glance toward movement direction
      const dx = e.clientX - last.current.x;
      const dy = e.clientY - last.current.y;
      const len = Math.hypot(dx, dy) || 1;
      const max = 3.2;
      setPupil({ dx: (dx / len) * max, dy: (dy / len) * max });
      last.current = { x: e.clientX, y: e.clientY, t: Date.now() };
    };
    window.addEventListener("mousemove", onMove);

    // occasional blink
    const blinkLoop = setInterval(() => {
      setBlink(true);
      setTimeout(() => setBlink(false), 150);
    }, 4200);

    return () => {
      window.removeEventListener("mousemove", onMove);
      clearInterval(blinkLoop);
      document.documentElement.classList.remove("eye-cursor-on");
    };
  }, [x, y]);

  if (!enabled) return null;

  return (
    <motion.div
      aria-hidden
      style={{ x: sx, y: sy }}
      className="pointer-events-none fixed top-0 left-0 z-[9999]"
    >
      <div style={{ transform: "translate(-50%, -50%)" }}>
        <svg width="46" height="30" viewBox="0 0 46 30" fill="none">
          {/* eye white almond */}
          <path
            d="M2 15 C 10 3, 36 3, 44 15 C 36 27, 10 27, 2 15 Z"
            fill="#FFFFFF"
            stroke="#1a1a1a"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          {/* iris + pupil glancing toward movement */}
          <g transform={`translate(${pupil.dx} ${pupil.dy})`}>
            <circle cx="23" cy="15" r="8" fill="#0395FF" stroke="#1a1a1a" strokeWidth="2" />
            <circle cx="23" cy="15" r="3.4" fill="#1a1a1a" />
            <circle cx="20.5" cy="12.5" r="1.4" fill="#FFFFFF" />
          </g>
          {/* eyelid for blink */}
          <motion.path
            d="M2 15 C 10 3, 36 3, 44 15 C 36 27, 10 27, 2 15 Z"
            fill="#FF78E5"
            stroke="#1a1a1a"
            strokeWidth="2.5"
            strokeLinejoin="round"
            initial={{ scaleY: 0 }}
            animate={{ scaleY: blink ? 1 : 0 }}
            transition={{ duration: 0.08 }}
            style={{ originY: "15px", transformBox: "fill-box" }}
          />
        </svg>
      </div>
    </motion.div>
  );
}

/* =========================================================
   BOUNCING PROFILE (uses 11.svg)
   - bounces off edges
   - stops when hovered or caught (dragging)
   - click => scroll home
   - can be dropped into trash bin (far left) or closed (X)
   - respawns after 5s with "Halo, I'm Back!" popup
========================================================= */
function BouncingProfile() {
  const x = useMotionValue(140);
  const y = useMotionValue(160);
  const [hovered, setHovered] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [gone, setGone] = useState(false);
  const [showBack, setShowBack] = useState(false);
  const [showWelcome, setShowWelcome] = useState(false);
  const [overTrash, setOverTrash] = useState(false);
  const [SIZE, setSIZE] = useState(138);
  const velocity = useRef({ vx: 3.4, vy: 2.8 });

  // Responsive profile size — smaller on phones
  useEffect(() => {
    const calc = () => setSIZE(window.innerWidth < 640 ? 84 : window.innerWidth < 1024 ? 112 : 138);
    calc();
    window.addEventListener("resize", calc);
    return () => window.removeEventListener("resize", calc);
  }, []);

  // Welcome popup on first paint — appears immediately, disappears after 5s
  useEffect(() => {
    setShowWelcome(true);
    const t = setTimeout(() => setShowWelcome(false), 5000);
    return () => clearTimeout(t);
  }, []);

  // Bounce loop — paused while hovered, dragging, or gone
  useEffect(() => {
    let raf: number;
    const tick = () => {
      const paused = dragging || hovered || gone;
      if (!paused) {
        const { vx, vy } = velocity.current;
        const nextX = x.get() + vx;
        const nextY = y.get() + vy;
        const w = window.innerWidth - SIZE;
        const h = window.innerHeight - SIZE;

        if (nextX <= 0 || nextX >= w) {
          velocity.current.vx = -vx;
          x.set(Math.max(0, Math.min(w, nextX)));
        } else x.set(nextX);

        if (nextY <= 0 || nextY >= h) {
          velocity.current.vy = -vy;
          y.set(Math.max(0, Math.min(h, nextY)));
        } else y.set(nextY);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [dragging, hovered, gone, x, y]);

  // Detect proximity to the trash bucket while dragging
  useEffect(() => {
    if (!dragging) {
      if (overTrash) setOverTrash(false);
      return;
    }
    let raf: number;
    const check = () => {
      const cx = x.get() + SIZE / 2;
      const cy = y.get() + SIZE / 2;
      // Trash zone: bottom-left corner area
      const inTrash = cx < 220 && cy > window.innerHeight - 280;
      setOverTrash(inTrash);
      raf = requestAnimationFrame(check);
    };
    raf = requestAnimationFrame(check);
    return () => cancelAnimationFrame(raf);
  }, [dragging, x, y, overTrash]);

  // Respawn after being trashed/closed
  const sendAway = () => {
    setGone(true);
    setHovered(false);
    setOverTrash(false);
    setTimeout(() => {
      // Drop back from the top with a fresh velocity
      x.set(window.innerWidth / 2 - SIZE / 2);
      y.set(120);
      velocity.current = { vx: 3.4, vy: 2.8 };
      setGone(false);
      setShowBack(true);
      setTimeout(() => setShowBack(false), 2600);
    }, 5000);
  };

  const handleClick = () => {
    if (dragging) return;
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <>
      {/* Welcome popup on load — anchored top-left of profile, follows it */}
      <AnimatePresence>
        {showWelcome && !gone && (
          <motion.div
            style={{ x, y, width: SIZE, height: SIZE }}
            className="fixed top-0 left-0 z-[80] pointer-events-none"
          >
            <motion.div
              initial={{ scale: 0, opacity: 0, rotate: -8 }}
              animate={{ scale: 1, opacity: 1, rotate: -3 }}
              exit={{ scale: 0, opacity: 0, y: -20 }}
              transition={{ type: "spring", stiffness: 280, damping: 16 }}
              className="absolute"
              style={{ right: SIZE - 18, top: -28, transformOrigin: "right bottom" }}
            >
              <div className="relative">
                <div
                  className="px-4 py-2.5 sm:px-6 sm:py-4 rounded-2xl sm:rounded-3xl border-[3px] sm:border-[4px] border-[#1a1a1a] shadow-[5px_5px_0_0_#1a1a1a] sm:shadow-[8px_8px_0_0_#1a1a1a] flex items-center gap-2 sm:gap-3 whitespace-nowrap"
                  style={{ backgroundColor: C.lime }}
                >
                  <motion.span
                    animate={{ rotate: [0, 18, -12, 18, 0] }}
                    transition={{ duration: 1.4, repeat: Infinity }}
                    className="text-lg sm:text-2xl"
                  >
                    ✨
                  </motion.span>
                  <div className="text-left">
                    <p className="text-[8px] sm:text-[10px] font-black uppercase tracking-[0.18em]" style={{ color: C.red }}>
                      welcome, fren
                    </p>
                    <p className="text-sm sm:text-xl font-black leading-tight" style={{ color: C.ink }}>
                      you found the <span style={{ color: C.red }}>vibe</span> ✦
                    </p>
                  </div>
                </div>
                <motion.span
                  animate={{ rotate: [0, 360] }}
                  transition={{ duration: 6, repeat: Infinity, ease: "linear" }}
                  className="absolute -top-3 -left-3 sm:-top-4 sm:-left-4 px-2 py-1 rounded-full text-[9px] sm:text-[10px] font-black border-[2px] border-[#1a1a1a]"
                  style={{ backgroundColor: C.pink, color: C.ink }}
                >
                  NEW ✿
                </motion.span>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Trash bucket — large, fixed at bottom-left while dragging */}
      <AnimatePresence>
        {dragging && !gone && (
          <motion.div
            initial={{ y: 200, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 200, opacity: 0 }}
            transition={{ type: "spring", stiffness: 220, damping: 22 }}
            className="fixed left-3 bottom-3 sm:left-6 sm:bottom-6 z-[60] flex flex-col items-center gap-2 sm:gap-3 pointer-events-none"
          >
            <motion.div
              animate={overTrash ? { scale: 1.12, rotate: [0, -4, 4, 0] } : { scale: 1, rotate: 0 }}
              transition={{ duration: overTrash ? 0.45 : 0.3, repeat: overTrash ? Infinity : 0 }}
              className="relative flex h-36 w-28 sm:h-52 sm:w-44 flex-col items-center justify-end rounded-2xl sm:rounded-[28px] border-[3px] sm:border-[4px] border-[#1a1a1a] shadow-[6px_6px_0_0_#1a1a1a] sm:shadow-[10px_10px_0_0_#1a1a1a] p-3 sm:p-4"
              style={{ backgroundColor: overTrash ? C.red : C.pink }}
            >
              {/* lid */}
              <div
                className="absolute -top-4 sm:-top-5 left-1/2 -translate-x-1/2 h-5 sm:h-6 w-[88%] rounded-t-2xl border-[3px] sm:border-[4px] border-[#1a1a1a]"
                style={{ backgroundColor: overTrash ? C.red : C.pink }}
              />
              {/* handle */}
              <div className="absolute -top-7 sm:-top-9 left-1/2 -translate-x-1/2 h-2.5 sm:h-3 w-10 sm:w-12 rounded-t-full border-[3px] border-[#1a1a1a] border-b-0" />
              {/* trash glyph */}
              <svg className="w-12 h-12 sm:w-20 sm:h-20" viewBox="0 0 24 24" fill="none" stroke={C.paper} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
                <path d="M10 11v6M14 11v6" />
              </svg>
              {/* slits */}
              <div className="mt-2 sm:mt-3 grid grid-cols-3 gap-1 sm:gap-1.5 opacity-70">
                {[...Array(3)].map((_, i) => (
                  <div key={i} className="h-1 w-4 sm:w-6 rounded-full bg-[#1a1a1a]" />
                ))}
              </div>
            </motion.div>
            <span
              className="px-3 sm:px-4 py-1 sm:py-1.5 rounded-full text-[10px] sm:text-xs font-black border-[2px] sm:border-[3px] border-[#1a1a1a] shadow-[3px_3px_0_0_#1a1a1a]"
              style={{ backgroundColor: overTrash ? C.lime : C.paper, color: C.ink }}
            >
              {overTrash ? "drop now ✦" : "drag me here"}
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* "Halo, I'm Back!" popup — anchored top-left of the profile */}
      <AnimatePresence>
        {showBack && (
          <motion.div
            initial={{ scale: 0, opacity: 0, y: 10 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0, opacity: 0 }}
            transition={{ type: "spring", stiffness: 320, damping: 18 }}
            style={{ x, y, width: SIZE, height: SIZE }}
            className="fixed top-0 left-0 z-[70] pointer-events-none"
          >
            {/* offset to top-left corner of the profile */}
            <div className="absolute" style={{ right: SIZE - 18, top: -24, transformOrigin: "right bottom" }}>
              <div
                className="whitespace-nowrap px-4 py-2 rounded-2xl border-[3px] border-[#1a1a1a] shadow-[4px_4px_0_0_#1a1a1a] text-sm font-black flex items-center gap-2"
                style={{ backgroundColor: C.lime, color: C.ink }}
              >
                <motion.span animate={{ rotate: [0, 24, -10, 0] }} transition={{ duration: 0.8, repeat: 2 }}>👋</motion.span>
                Halo, I&apos;m Back!
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Profile bubble */}
      <AnimatePresence>
        {!gone && (
          <motion.div
            drag
            dragMomentum={false}
            dragElastic={0.4}
            onDragStart={() => setDragging(true)}
            onDragEnd={(_, info) => {
              setDragging(false);
              const cx = info.point.x;
              const cy = info.point.y;
              // If dropped over the trash bucket area
              if (cx < 220 && cy > window.innerHeight - 280) {
                sendAway();
                return;
              }
              // toss with momentum
              velocity.current.vx = Math.max(-10, Math.min(10, info.velocity.x / 80)) || 3;
              velocity.current.vy = Math.max(-10, Math.min(10, info.velocity.y / 80)) || 2.6;
            }}
            onClick={handleClick}
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
            style={{ x, y, width: SIZE, height: SIZE }}
            initial={{ scale: 0 }}
            animate={
              overTrash
                ? { scale: 0.7, rotate: -20 }
                : hovered || dragging
                ? { scale: 1, rotate: 0 }
                : { scale: [1, 1.14, 0.96, 1.14, 1], rotate: [0, 360] }
            }
            exit={{ scale: 0, rotate: 720, opacity: 0, y: "+=200" }}
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.94 }}
            whileDrag={overTrash ? { scale: 0.7, cursor: "grabbing" } : { scale: 1.18, cursor: "grabbing" }}
            transition={
              hovered || dragging || overTrash
                ? { type: "spring", stiffness: 300, damping: 20 }
                : {
                    scale: { duration: 1.2, repeat: Infinity, ease: "easeInOut" },
                    rotate: { duration: 9, repeat: Infinity, ease: "linear" },
                  }
            }
            className="fixed top-0 left-0 z-[55] cursor-grab select-none"
          >
            <div className="relative w-full h-full">
              {/* pulsing ring only when free-floating */}
              {!hovered && !dragging && (
                <motion.div
                  animate={{ scale: [1, 1.45, 1], opacity: [0.55, 0, 0.55] }}
                  transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
                  className="absolute -inset-1 rounded-full"
                  style={{ backgroundColor: C.lime }}
                />
              )}

              {/* avatar uses 11.svg — colored border, not black */}
              <div
                className="relative w-full h-full rounded-full overflow-hidden border-[5px] shadow-[6px_6px_0_0_#05A552] bg-white"
                style={{ borderColor: "#05A552" }}
              >
                <img src={PROFILE} alt="Ali Alatas" className="w-full h-full object-contain p-1 pointer-events-none" draggable={false} />
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

/* =========================================================
   FLOATING PUBLIC-SVG DECORATIONS
========================================================= */
const Decor = ({
  src,
  x,
  y,
  size,
  dur,
  delay = 0,
  spin = true,
  mobileFactor = 0.45,
  mobileOpacity = 0.28,
  progress,
}: {
  src: string;
  x: string;
  y: string;
  size: number;
  dur: number;
  delay?: number;
  spin?: boolean;
  mobileFactor?: number;
  mobileOpacity?: number;
  progress?: MotionValue<number>;
}) => {
  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => {
    const calc = () => setIsMobile(window.innerWidth < 640);
    calc();
    window.addEventListener("resize", calc);
    return () => window.removeEventListener("resize", calc);
  }, []);
  const renderedSize = isMobile ? Math.round(size * mobileFactor) : size;
  // scroll parallax: bigger stickers sit "closer" and drift further
  const drift = (renderedSize / 300) * 140;
  const still = useMotionValue(0.5);
  const driftY = useTransform(progress ?? still, [0, 1], [drift, -drift]);
  return (
    <motion.div
      aria-hidden
      className="absolute pointer-events-none select-none"
      style={{
        left: x,
        top: y,
        width: renderedSize,
        height: renderedSize,
        opacity: isMobile ? mobileOpacity : 1,
        y: driftY,
      }}
    >
      <motion.img
        src={src}
        alt=""
        draggable={false}
        className="w-full h-full"
        animate={{
          y: [0, -22, 0],
          rotate: spin ? [0, 360] : [-8, 8, -8],
          scale: [1, 1.08, 1],
        }}
        transition={{ duration: dur, repeat: Infinity, ease: "easeInOut", delay }}
      />
    </motion.div>
  );
};

// A scattered field of the public SVGs — varied sizes (XL / L / M / S), non-uniform
const ScatteredDecor = ({ offset = 0 }: { offset?: number }) => {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const layout = [
    { x: "4%", y: "10%", size: 300, dur: 14, spin: false }, // XL
    { x: "84%", y: "6%", size: 128, dur: 9, spin: true },    // M
    { x: "74%", y: "28%", size: 220, dur: 16, spin: false },// L
    { x: "2%", y: "44%", size: 88, dur: 7, spin: true },    // S
    { x: "90%", y: "52%", size: 260, dur: 18, spin: false },// XL
    { x: "15%", y: "70%", size: 140, dur: 10, spin: true },  // M
    { x: "82%", y: "78%", size: 96, dur: 6, spin: true },   // S
    { x: "24%", y: "86%", size: 200, dur: 13, spin: false },// L
    { x: "50%", y: "16%", size: 80, dur: 8, spin: true },   // S
    { x: "60%", y: "62%", size: 116, dur: 11, spin: true },  // M
  ];
  return (
    <div ref={ref} className="absolute inset-0 overflow-hidden">
      {layout.map((it, i) => (
        <Decor
          progress={scrollYProgress}
          key={i}
          src={ICONS[(i + offset) % ICONS.length]}
          x={it.x}
          y={it.y}
          size={it.size}
          dur={it.dur}
          delay={i * 0.3}
          spin={it.spin}
        />
      ))}
    </div>
  );
};

/* =========================================================
   REVEAL ON SCROLL
========================================================= */
const Reveal = ({
  children,
  delay = 0,
  y = 60,
}: {
  children: React.ReactNode;
  delay?: number;
  y?: number;
}) => {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true, margin: "-80px" });
  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, y, filter: "blur(10px)" }}
      animate={inView ? { opacity: 1, y: 0, filter: "blur(0px)" } : {}}
      transition={{ duration: 0.9, delay, ease: [0.16, 1, 0.3, 1] }}
    >
      {children}
    </motion.div>
  );
};

/* =========================================================
   RADAR HEATMAP — polar heatmap of interests.
   - the wheel gets painted clockwise when it scrolls in
   - a radar sweep scans it: each lane pops out as the beam
     passes, a blip hops along, the hub reads the lane out
   - hover (desktop) or tap a lane / chip to lock it
   - wide screens: labels ride along each lane (radial, so
     they never collide); phones: labels move into a tidy
     chip list under the wheel
========================================================= */
const RADAR_ITEMS = [
  { label: "Faith Vibes", heat: 0.96 },
  { label: "Fiqh Hours", heat: 0.93 },
  { label: "Sufi Hearts", heat: 0.92 },
  { label: "Theo Talks", heat: 0.91 },
  { label: "Big Ideas", heat: 0.9 },
  { label: "History", heat: 0.89 },
  { label: "Academia", heat: 0.88 },
  { label: "Research", heat: 0.87 },
  { label: "Teaching", heat: 0.87 },
  { label: "Community", heat: 0.86 },
  { label: "Social", heat: 0.85 },
  { label: "Projects", heat: 0.84 },
  { label: "Art Brain", heat: 0.83 },
  { label: "Lit", heat: 0.82 },
  { label: "Culture", heat: 0.81 },
  { label: "Science", heat: 0.8 },
];

// hottest first; `chip` = label pill style that reads best on that colour
const HEAT_LEVELS = [
  { above: 0.93, color: C.red, word: "on fire", chip: "dark" },
  { above: 0.9, color: C.pink, word: "obsessed", chip: "dark" },
  { above: 0.86, color: C.lime, word: "locked in", chip: "light" },
  { above: 0.83, color: "#05A552", word: "warm", chip: "dark" },
  { above: 0.81, color: C.blue, word: "simmering", chip: "light" },
  { above: -Infinity, color: "#FFD400", word: "warming up", chip: "light" },
] as const;
const heatLevel = (h: number) => HEAT_LEVELS.find((l) => h > l.above)!;

const R_CX = 250;
const R_CY = 250;
const R_OUTER = 228;
const R_INNER = 60;
const R_SLICE = 360 / RADAR_ITEMS.length;
const rad = (deg: number) => (deg * Math.PI) / 180;
const polar = (r: number, deg: number): [number, number] => [R_CX + Math.cos(rad(deg)) * r, R_CY + Math.sin(rad(deg)) * r];
const laneMid = (i: number) => i * R_SLICE - 90; // lane 0 points straight up
const laneStart = (i: number) => laneMid(i) - R_SLICE / 2;

function wedgePath(i: number) {
  const s = laneStart(i);
  const e = s + R_SLICE;
  const [x1, y1] = polar(R_INNER, s);
  const [x2, y2] = polar(R_OUTER, s);
  const [x3, y3] = polar(R_OUTER, e);
  const [x4, y4] = polar(R_INNER, e);
  return `M ${x1} ${y1} L ${x2} ${y2} A ${R_OUTER} ${R_OUTER} 0 0 1 ${x3} ${y3} L ${x4} ${y4} A ${R_INNER} ${R_INNER} 0 0 0 ${x1} ${y1} Z`;
}

// pie slice from the first lane's edge, `p` of the way round (used to paint the wheel in)
function piePath(p: number) {
  const r = R_OUTER + 16;
  if (p >= 0.999) return `M ${R_CX - r} ${R_CY} A ${r} ${r} 0 1 1 ${R_CX + r} ${R_CY} A ${r} ${r} 0 1 1 ${R_CX - r} ${R_CY} Z`;
  const s = laneStart(0);
  const e = s + 360 * Math.max(0.001, p);
  const [x1, y1] = polar(r, s);
  const [x2, y2] = polar(r, e);
  return `M ${R_CX} ${R_CY} L ${x1} ${y1} A ${r} ${r} 0 ${e - s > 180 ? 1 : 0} 1 ${x2} ${y2} Z`;
}

const POP = 8; // how far the active lane slides out
const SPRING = { type: "spring", stiffness: 380, damping: 22 } as const;

function RadarMap() {
  const N = RADAR_ITEMS.length;
  const wrapRef = useRef<HTMLDivElement>(null);
  const shown = useInView(wrapRef, { once: true, margin: "-80px" });
  const onScreen = useInView(wrapRef, { margin: "120px 0px" });
  const reduce = useReducedMotion();

  // --- intro: paint the wheel clockwise ---
  const paint = useMotionValue(0);
  const clipD = useTransform(paint, piePath);
  useEffect(() => {
    if (!shown) return;
    if (reduce) return paint.set(1);
    const c = animate(paint, 1, { duration: 1.6, ease: [0.65, 0, 0.35, 1], delay: 0.15 });
    return () => c.stop();
  }, [shown, reduce, paint]);

  // --- radar sweep: drives which lane is "being scanned" ---
  const angle = useMotionValue(laneMid(0));
  const [scan, setScan] = useState(0);
  const [pinned, setPinned] = useState<number | null>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  const active = pinned ?? hovered ?? scan;

  useEffect(() => {
    if (!shown || !onScreen || reduce) return;
    const from = angle.get();
    const c = animate(angle, [from, from + 360], { duration: 16, ease: "linear", repeat: Infinity, delay: 1.6 });
    return () => c.stop();
  }, [shown, onScreen, reduce, angle]);

  useMotionValueEvent(angle, "change", (a) => {
    const turned = (((a - laneStart(0)) % 360) + 360) % 360;
    setScan(Math.floor(turned / R_SLICE) % N);
  });

  const beamD = useTransform(angle, (a) => {
    const [x1, y1] = polar(R_OUTER, a);
    const [x2, y2] = polar(R_OUTER, a - 38);
    return `M ${R_CX} ${R_CY} L ${x1} ${y1} A ${R_OUTER} ${R_OUTER} 0 0 0 ${x2} ${y2} Z`;
  });
  const beamX = useTransform(angle, (a) => polar(R_OUTER, a)[0]);
  const beamY = useTransform(angle, (a) => polar(R_OUTER, a)[1]);

  const toggle = (i: number) => setPinned((p) => (p === i ? null : i));
  const hoverIn = (i: number) => (e: React.PointerEvent) => e.pointerType === "mouse" && setHovered(i);

  const act = RADAR_ITEMS[active];
  const actLevel = heatLevel(act.heat);
  const [popX, popY] = [Math.cos(rad(laneMid(active))) * POP, Math.sin(rad(laneMid(active))) * POP];
  const [blipX, blipY] = polar(R_INNER + (R_OUTER - R_INNER) * 0.88, laneMid(active));

  return (
    <div ref={wrapRef} className="relative w-full max-w-[600px] mx-auto">
      <svg viewBox="0 0 500 500" className="w-full h-auto overflow-visible select-none" role="img" aria-label="Interest heatmap">
        <defs>
          <radialGradient id="radarGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={C.ink} stopOpacity="0" />
            <stop offset="100%" stopColor={C.ink} stopOpacity="0.08" />
          </radialGradient>
          <clipPath id="radarPaint">
            <motion.path d={clipD} />
          </clipPath>
        </defs>

        {/* soft halo that breathes */}
        <motion.circle
          cx={R_CX}
          cy={R_CY}
          fill="url(#radarGlow)"
          initial={{ r: R_OUTER, opacity: 0 }}
          animate={shown ? (reduce ? { r: R_OUTER + 10, opacity: 1 } : { r: [R_OUTER + 4, R_OUTER + 16, R_OUTER + 4], opacity: 1 }) : {}}
          transition={{ r: { duration: 4, repeat: Infinity, ease: "easeInOut" }, opacity: { duration: 0.6 } }}
        />

        {/* heat lanes, painted in clockwise */}
        <g clipPath="url(#radarPaint)">
          {RADAR_ITEMS.map((it, i) => {
            const on = i === active;
            const dx = Math.cos(rad(laneMid(i))) * POP;
            const dy = Math.sin(rad(laneMid(i))) * POP;
            return (
              <motion.path
                key={it.label}
                d={wedgePath(i)}
                fill={heatLevel(it.heat).color}
                stroke={C.ink}
                strokeWidth={on ? 2.5 : 1.5}
                strokeLinejoin="round"
                className="cursor-pointer"
                animate={{ x: on ? dx : 0, y: on ? dy : 0, opacity: pinned !== null && !on ? 0.35 : 1 }}
                transition={{ x: SPRING, y: SPRING, opacity: { duration: 0.3 } }}
                whileTap={{ opacity: 0.8 }}
                onPointerEnter={hoverIn(i)}
                onPointerLeave={() => setHovered(null)}
                onClick={() => toggle(i)}
              >
                <title>{`${it.label}: ${heatLevel(it.heat).word}`}</title>
              </motion.path>
            );
          })}
        </g>

        {/* radar grid — rings + spokes draw themselves in */}
        <g pointerEvents="none">
          {[0.25, 0.5, 0.75].map((k, i) => (
            <motion.circle
              key={`ring-${k}`}
              cx={R_CX}
              cy={R_CY}
              r={R_INNER + (R_OUTER - R_INNER) * k}
              fill="none"
              stroke={C.ink}
              strokeOpacity={0.45}
              strokeWidth={1}
              strokeDasharray="3 5"
              initial={{ pathLength: 0, opacity: 0 }}
              animate={shown ? { pathLength: 1, opacity: 1 } : {}}
              transition={{ duration: 1, delay: 0.9 + i * 0.12, ease: "easeOut" }}
            />
          ))}
          {[0, 90, 180, 270].map((deg, i) => {
            const [x1, y1] = polar(R_INNER, deg);
            const [x2, y2] = polar(R_OUTER + 8, deg);
            return (
              <motion.line
                key={`axis-${deg}`}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={C.ink}
                strokeWidth={1.5}
                strokeOpacity={0.55}
                initial={{ pathLength: 0 }}
                animate={shown ? { pathLength: 1 } : {}}
                transition={{ duration: 0.6, delay: 1.1 + i * 0.08 }}
              />
            );
          })}
        </g>

        {/* the sweeping beam */}
        {!reduce && (
          <motion.g pointerEvents="none" initial={{ opacity: 0 }} animate={shown ? { opacity: 1 } : {}} transition={{ delay: 1.6, duration: 0.5 }}>
            <motion.path d={beamD} fill={C.ink} fillOpacity={0.13} />
            <motion.line x1={R_CX} y1={R_CY} x2={beamX} y2={beamY} stroke={C.ink} strokeWidth={2.5} strokeLinecap="round" />
          </motion.g>
        )}

        {/* outer rim */}
        <motion.circle
          cx={R_CX}
          cy={R_CY}
          r={R_OUTER}
          fill="none"
          stroke={C.ink}
          strokeWidth={3}
          pointerEvents="none"
          initial={{ pathLength: 0 }}
          animate={shown ? { pathLength: 1 } : {}}
          transition={{ duration: 1.6, ease: [0.65, 0, 0.35, 1], delay: 0.15 }}
          style={{ rotate: -90 - R_SLICE / 2 }}
        />

        {/* lane labels along each lane (wide screens only) */}
        <g className="hidden md:inline" pointerEvents="none">
          {RADAR_ITEMS.map((it, i) => {
            const mid = laneMid(i);
            const [lx, ly] = polar(R_INNER + (R_OUTER - R_INNER) * 0.58, mid);
            const rot = Math.cos(rad(mid)) < -0.01 ? mid + 180 : mid; // keep text upright
            const on = i === active;
            const light = heatLevel(it.heat).chip === "light";
            const w = it.label.length * 6.9 + 18;
            const h = 19;
            return (
              // pop (framer translate) → static radial rotation → fade-in
              <motion.g
                key={it.label}
                animate={{ x: on ? Math.cos(rad(mid)) * POP : 0, y: on ? Math.sin(rad(mid)) * POP : 0 }}
                transition={SPRING}
              >
                <g transform={`rotate(${rot} ${lx} ${ly})`}>
                  <motion.g initial={{ opacity: 0 }} animate={shown ? { opacity: 1 } : {}} transition={{ delay: 1.3 + i * 0.04, duration: 0.35 }}>
                    <rect
                      x={lx - w / 2}
                      y={ly - h / 2}
                      width={w}
                      height={h}
                      rx={h / 2}
                      fill={on ? C.ink : light ? C.bg : C.ink}
                      stroke={C.ink}
                      strokeWidth={1.5}
                    />
                    <text
                      x={lx}
                      y={ly + 0.5}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fontFamily="system-ui, sans-serif"
                      fontWeight={900}
                      fontSize={10.5}
                      letterSpacing={0.2}
                      fill={on ? C.lime : light ? C.ink : C.bg}
                    >
                      {it.label}
                    </text>
                  </motion.g>
                </g>
              </motion.g>
            );
          })}
        </g>

        {/* blip that hops to the active lane + a ping ripple */}
        <g pointerEvents="none">
          {shown && (
            <motion.circle
              key={`ping-${active}`}
              cx={blipX + popX}
              cy={blipY + popY}
              fill="none"
              stroke={C.ink}
              strokeWidth={2}
              initial={{ r: 5, opacity: 0.9 }}
              animate={{ r: 24, opacity: 0 }}
              transition={{ duration: 0.9, ease: "easeOut" }}
            />
          )}
          <motion.circle
            r={6}
            fill={C.bg}
            stroke={C.ink}
            strokeWidth={2.5}
            initial={false}
            animate={{ cx: blipX + popX, cy: blipY + popY, opacity: shown ? 1 : 0 }}
            transition={{ ...SPRING, opacity: { delay: 1.6 } }}
          />
        </g>

        {/* hub: reads out the active lane */}
        <motion.circle
          cx={R_CX}
          cy={R_CY}
          fill={C.bg}
          strokeWidth={3}
          initial={{ r: 0 }}
          animate={shown ? { r: reduce ? R_INNER : [R_INNER, R_INNER + 3, R_INNER], stroke: pinned !== null ? C.red : C.ink } : {}}
          transition={{ r: reduce ? { duration: 0.4 } : { duration: 2.4, repeat: Infinity, ease: "easeInOut" }, stroke: { duration: 0.3 } }}
        />
        <AnimatePresence initial={false} mode="wait">
          <motion.g
            key={act.label}
            pointerEvents="none"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: shown ? 1 : 0, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          >
            <text x={R_CX} y={R_CY - 7} textAnchor="middle" dominantBaseline="middle" fontFamily="system-ui, sans-serif" fontWeight={900} fontSize={act.label.length > 9 ? 12 : 14} fill={C.ink}>
              {act.label}
            </text>
            <text x={R_CX} y={R_CY + 12} textAnchor="middle" dominantBaseline="middle" fontFamily="system-ui, sans-serif" fontWeight={800} fontSize={8.5} letterSpacing={1} fill={C.red}>
              {actLevel.word.toUpperCase()}
            </text>
          </motion.g>
        </AnimatePresence>
      </svg>

      {/* phones: labels as a tidy chip list; the highlight glides with the scan */}
      <div className="md:hidden mt-6 grid grid-cols-2 gap-2">
        {RADAR_ITEMS.map((it, i) => {
          const lvl = heatLevel(it.heat);
          const on = i === active;
          return (
            <motion.button
              key={it.label}
              type="button"
              aria-pressed={pinned === i}
              onClick={() => toggle(i)}
              initial={{ opacity: 0, y: 14, scale: 0.9 }}
              animate={shown ? { opacity: 1, y: 0, scale: 1 } : {}}
              transition={{ delay: 0.5 + i * 0.035, type: "spring", stiffness: 420, damping: 26 }}
              whileTap={{ scale: 0.94 }}
              className="relative flex items-center gap-2 rounded-full border-2 border-[#1a1a1a] bg-white px-3 py-2 text-left"
              style={{ boxShadow: pinned === i ? "3px 3px 0 0 #1a1a1a" : "none" }}
            >
              {on && (
                <motion.span
                  layoutId="radar-chip-active"
                  className="absolute inset-0 rounded-full"
                  style={{ backgroundColor: lvl.color }}
                  transition={{ type: "spring", stiffness: 500, damping: 38 }}
                />
              )}
              <span className="relative w-3 h-3 shrink-0 rounded-full border-2 border-[#1a1a1a]" style={{ backgroundColor: lvl.color }} />
              <span className="relative min-w-0 truncate text-xs font-black">{it.label}</span>
            </motion.button>
          );
        })}
      </div>

      {/* heat key */}
      <div className="mt-5 flex flex-wrap justify-center gap-x-3 gap-y-2">
        {HEAT_LEVELS.map((l, i) => (
          <motion.span
            key={l.word}
            initial={{ opacity: 0, y: 8 }}
            animate={shown ? { opacity: actLevel.word === l.word ? 1 : 0.55, y: 0 } : {}}
            transition={{ opacity: { duration: 0.25 }, y: { delay: 1.4 + i * 0.05 } }}
            className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider"
          >
            <motion.span
              className="w-2.5 h-2.5 rounded-full border-2 border-[#1a1a1a]"
              style={{ backgroundColor: l.color }}
              animate={{ scale: actLevel.word === l.word ? 1.35 : 1 }}
              transition={SPRING}
            />
            {l.word}
          </motion.span>
        ))}
      </div>
    </div>
  );
}

/* =========================================================
   LIVE WIDGET BITS — shared by the Logbook feed and the
   Tillnite shelf (data sync lives in src/lib/liveSync.ts)
========================================================= */
function relTime(from: number, now: number) {
  const s = Math.max(1, Math.floor((now - from) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  if (d < 365) return `${Math.floor(d / 30)}mo ago`;
  return `${Math.floor(d / 365)}y ago`;
}

const SYNC_STATUS: Record<LiveStatus, { label: string; dot: string; pulse: boolean }> = {
  idle: { label: "waking up", dot: "#FFD400", pulse: true },
  syncing: { label: "syncing", dot: "#FFD400", pulse: true },
  live: { label: "live", dot: C.red, pulse: true },
  offline: { label: "offline", dot: C.paper, pulse: false },
};

// "Latest · live ● …… synced 09:41:07"
function LiveHeader({ label, status, syncedAt, className = "" }: { label: string; status: LiveStatus; syncedAt: number | null; className?: string }) {
  const st = SYNC_STATUS[status];
  return (
    <div className={`flex items-center justify-between gap-3 ${className}`}>
      <div className="flex items-center gap-2">
        <motion.div
          animate={st.pulse ? { scale: [1, 1.4, 1], opacity: [1, 0.5, 1] } : { scale: 1, opacity: 1 }}
          transition={st.pulse ? { duration: 1.4, repeat: Infinity } : { duration: 0.2 }}
          className="w-3 h-3 rounded-full border-2 border-[#1a1a1a]"
          style={{ backgroundColor: st.dot }}
        />
        <span className="font-black text-sm uppercase tracking-wide">
          {label} · {st.label}
        </span>
      </div>
      <span className="font-mono text-[10px] opacity-60">{syncedAt ? `synced ${new Date(syncedAt).toLocaleTimeString()}` : "--:--:--"}</span>
    </div>
  );
}

// A number that flips when its live value changes
function LiveNumber({ value, className = "" }: { value: number | undefined; className?: string }) {
  return (
    <span className={`relative inline-flex overflow-hidden align-bottom ${className}`}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={value ?? "empty"}
          initial={{ y: "-100%", opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: "100%", opacity: 0 }}
          transition={{ type: "spring", stiffness: 400, damping: 30 }}
        >
          {value ?? "–"}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/* =========================================================
   LOGBOOK — newest posts, synced live with logbooks.vercel.app
   (same Supabase data, see src/lib/logbook.ts)
========================================================= */
const CATEGORY_STYLE: Record<string, { bg: string; fg: string }> = {
  fiction: { bg: C.pink, fg: C.ink },
  civilization: { bg: C.blue, fg: C.paper },
  academic: { bg: C.ink, fg: C.paper },
  articles: { bg: C.red, fg: C.paper },
  poetry: { bg: "#FFD400", fg: C.ink },
  journal: { bg: C.paper, fg: C.ink },
};
const categoryStyle = (slug?: string) => CATEGORY_STYLE[slug ?? ""] ?? { bg: C.paper, fg: C.ink };

function LogbookFeed({ sync }: { sync: LiveState<LogbookData> }) {
  const feed = sync.data;
  const now = sync.syncedAt ?? 0;

  return (
    <motion.div
      whileHover={{ rotate: -2, y: -8 }}
      className="relative p-7 rounded-3xl border-[3px] border-[#1a1a1a] shadow-[10px_10px_0_0_#1a1a1a]"
      style={{ backgroundColor: C.lime, transform: "rotate(2deg)" }}
    >
      <LiveHeader label="Latest" status={sync.status} syncedAt={sync.syncedAt} className="mb-5" />

      <ul className="space-y-3">
        {feed ? (
          feed.entries.map((e, i) => {
            const tag = categoryStyle(e.category?.slug);
            return (
              <motion.li key={e.slug} layout initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + i * 0.08 }} whileHover={{ x: 6, transition: { type: "spring", stiffness: 420, damping: 18 } }}>
                <a href={postUrl(e.slug)} target="_blank" rel="noopener noreferrer" className="group block border-b border-[#1a1a1a]/25 pb-3">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black border-2 border-[#1a1a1a]" style={{ backgroundColor: tag.bg, color: tag.fg }}>
                      {e.category?.name ?? "Logbook"}
                    </span>
                    {e.publishedAt > 0 && (
                      <span className="font-mono text-[10px] opacity-60" title={new Date(e.publishedAt).toLocaleString()}>
                        {relTime(e.publishedAt, now)}
                      </span>
                    )}
                  </div>
                  <span className="font-bold text-sm leading-snug line-clamp-2 group-hover:underline">{e.title}</span>
                </a>
              </motion.li>
            );
          })
        ) : sync.status === "offline" ? (
          <li className="border-b border-[#1a1a1a]/25 pb-3 text-sm font-bold">
            Can&apos;t reach the Logbook right now.{" "}
            <a href={LOGBOOK_URL} target="_blank" rel="noopener noreferrer" className="underline">
              Read it there
            </a>
          </li>
        ) : (
          [0, 1, 2, 3, 4].map((i) => (
            <li key={i} className="border-b border-[#1a1a1a]/25 pb-3">
              <div className="h-4 w-20 mb-2 rounded-full bg-[#1a1a1a]/15 animate-pulse" />
              <div className="h-4 w-4/5 rounded bg-[#1a1a1a]/15 animate-pulse" />
            </li>
          ))
        )}
      </ul>

      <div className="mt-4 flex items-center justify-between gap-3 font-mono text-[10px] font-bold">
        <span>
          <LiveNumber value={feed?.total} /> entries so far
        </span>
        <a href={LOGBOOK_URL} target="_blank" rel="noopener noreferrer" className="underline">
          see all →
        </a>
      </div>
    </motion.div>
  );
}

function LogbookSection() {
  const ref = useRef<HTMLElement>(null);
  // Only keep syncing while the section is (nearly) on screen
  const inView = useInView(ref, { margin: "300px 0px 300px 0px" });
  const sync = useLogbookFeed(inView);
  const total = sync.data?.total;

  return (
    <section ref={ref} className="relative py-32 px-6 overflow-hidden">
      <ScatteredDecor offset={6} />
      <div className="relative z-10 max-w-6xl mx-auto grid lg:grid-cols-[1.2fr_1fr] gap-12 items-start">
        <div>
          <PopIn>
            <span className="inline-flex items-center gap-2 px-4 py-1.5 mb-6 rounded-full font-bold text-xs border-[2px] border-[#1a1a1a] uppercase tracking-wider" style={{ backgroundColor: C.lime }}>
              External archive
            </span>
          </PopIn>
          <RevealHeading className="text-[clamp(2.5rem,8vw,6rem)] font-black leading-[0.9] tracking-tighter mb-6">
            <span style={{ color: C.ink }}>
              <Words text="The" />{" "}
            </span>
            <span style={{ color: C.blue }}>
              <Words text="Logbook." />
            </span>
          </RevealHeading>
          <Reveal delay={0.2}>
            <p className="text-xl md:text-2xl font-bold mb-6 leading-snug">A live timeline of papers, fiction, poetry, and 2am thoughts that actually stuck.</p>
          </Reveal>
          <Reveal delay={0.3}>
            <p className="text-lg leading-relaxed text-[#1a1a1a]/80 mb-4">
              This is the{" "}
              <Marker color={C.pink}>raw feed</Marker>{" "}
              behind everything: academic papers, fiction, poetry, civilization takes, and journal notes
              {total ? <>, <span className="font-bold">{total} entries</span> so far</> : null}. The latest ones on the right come straight from the Logbook, so they show up here the moment I hit publish.
            </p>
          </Reveal>
          <Reveal delay={0.4}>
            <p className="text-lg leading-relaxed text-[#1a1a1a]/80 mb-8">
              It lives on its own site so it feels like a real field journal, dated and{" "}
              <span className="font-bold" style={{ color: C.red }}>a little messy on purpose.</span>
            </p>
          </Reveal>
          <Reveal delay={0.5}>
            <Magnetic>
              <motion.a whileHover={{ x: 6, y: -3 }} whileTap={{ scale: 0.96 }} href={LOGBOOK_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-3 px-8 py-4 rounded-full font-bold text-base border-[3px] border-[#1a1a1a] shadow-[5px_5px_0_0_#1a1a1a] transition-shadow hover:shadow-[8px_8px_0_0_#1a1a1a]" style={{ backgroundColor: C.blue, color: C.paper }}>
                Open latest entries
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M7 17L17 7M17 7H7M17 7V17" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </motion.a>
            </Magnetic>
          </Reveal>
        </div>
        <Reveal delay={0.2}>
          <Tilt>
            <LogbookFeed sync={sync} />
          </Tilt>
        </Reveal>
      </div>
    </section>
  );
}

/* =========================================================
   TILLNITE — live shelf, synced with Tillnite Studio's own
   catalog (same Firestore data, see src/lib/tillnite.ts)
========================================================= */
const MOOD_STYLE: Record<MoodKey, { bg: string; fg: string }> = {
  "midnight-theory": { bg: C.blue, fg: C.paper },
  "16-after-office": { bg: C.lime, fg: C.ink },
  "every-wake-up": { bg: "#FFD400", fg: C.ink },
  "transit-transit": { bg: C.red, fg: C.paper },
};
const MOOD_LABEL: Record<string, string> = Object.fromEntries(MOODS.map((m) => [m.key, m.label]));

function TillniteShelfCard({ sync, stats }: { sync: LiveState<ShelfData>; stats: ShelfStats | null }) {
  const now = sync.syncedAt ?? 0;
  const tiles = [
    { n: stats?.total, label: "on the shelf", bg: C.paper },
    { n: stats?.ready, label: "ready to borrow", bg: C.lime },
    { n: stats?.out, label: "out on loan", bg: "#FFF5B5" },
  ];

  return (
    <motion.div
      whileHover={{ rotate: 2, y: -8 }}
      className="relative p-7 rounded-3xl border-[3px] border-[#1a1a1a] shadow-[10px_10px_0_0_#1a1a1a]"
      style={{ backgroundColor: C.pink, transform: "rotate(-2deg)" }}
    >
      <div className="font-mono text-xs mb-3 opacity-70">// the library, but make it fun</div>

      <LiveHeader label="Shelf" status={sync.status} syncedAt={sync.syncedAt} className="mb-4" />

      {/* shelf in numbers */}
      <div className="grid grid-cols-3 gap-2 mb-2">
        {tiles.map((t, i) => (
          <motion.div
            key={t.label}
            className="rounded-2xl border-[2px] border-[#1a1a1a] px-3 py-2.5"
            style={{ backgroundColor: t.bg }}
            initial={{ opacity: 0, y: 16, scale: 0.85 }}
            whileInView={{ opacity: 1, y: 0, scale: 1 }}
            viewport={{ once: true }}
            transition={{ type: "spring", stiffness: 380, damping: 18, delay: 0.1 + i * 0.08 }}
            whileHover={{ y: -4, rotate: i % 2 ? 2 : -2, transition: { type: "spring", stiffness: 420, damping: 18 } }}
          >
            <LiveNumber value={t.n} className="font-black text-2xl sm:text-3xl leading-none tracking-tight" />
            <div className="text-[10px] sm:text-[11px] font-bold opacity-80 leading-tight mt-1">{t.label}</div>
          </motion.div>
        ))}
      </div>

      {/* the four reading moods */}
      <div className="grid grid-cols-2 gap-2 mb-5">
        {MOODS.map((m, i) => {
          const s = MOOD_STYLE[m.key];
          const v = stats?.moods[m.key];
          return (
            <motion.a
              key={m.key}
              href={moodUrl(m.key)}
              target="_blank"
              rel="noopener noreferrer"
              initial={{ opacity: 0, scale: 0.8 }}
              whileInView={{ opacity: 1, scale: 1 }}
              viewport={{ once: true }}
              transition={{ delay: 0.1 + i * 0.08 }}
              whileHover={{ y: -4, rotate: i % 2 ? 1.5 : -1.5, transition: { type: "spring", stiffness: 420, damping: 18 } }}
              whileTap={{ scale: 0.96 }}
              className="group block rounded-2xl border-[2px] border-[#1a1a1a] p-3"
              style={{ backgroundColor: s.bg, color: s.fg }}
            >
              <div className="font-mono text-[10px] opacity-70">0{i + 1} · mood</div>
              <div className="font-black text-base leading-tight group-hover:underline">{m.label}</div>
              <div className="text-[11px] font-semibold opacity-80">{m.short}</div>
              <div className="mt-2 font-mono text-[10px] font-bold">
                {v ? (
                  <>
                    <LiveNumber value={v.free} />/{v.count} free now
                  </>
                ) : (
                  "…"
                )}
              </div>
            </motion.a>
          );
        })}
      </div>

      {/* newest arrivals */}
      <div className="flex items-center justify-between mb-2">
        <span className="font-black text-xs uppercase tracking-wide">Fresh on the shelf</span>
        <span className="font-mono text-[10px] opacity-60">newest first</span>
      </div>
      <ul className="space-y-2.5">
        {stats ? (
          stats.fresh.map((b, i) => {
            const ready = isReady(b);
            return (
              <motion.li key={b.id} layout initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.06 }} whileHover={{ x: -6, transition: { type: "spring", stiffness: 420, damping: 18 } }}>
                <a
                  href={bookUrl(b.id)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex items-center justify-between gap-3 rounded-xl border-2 border-[#1a1a1a] bg-white/60 px-3 py-2"
                >
                  <span className="min-w-0">
                    <span className="block font-bold text-sm leading-snug line-clamp-2 group-hover:underline">{b.title}</span>
                    <span className="block font-mono text-[10px] opacity-60 truncate">
                      {MOOD_LABEL[b.mood] ?? "The shelf"}
                      {b.createdAt ? ` · added ${relTime(b.createdAt, now)}` : ""}
                    </span>
                  </span>
                  <span
                    className="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-black border-2 border-[#1a1a1a]"
                    style={{ backgroundColor: ready ? C.lime : "#FFF5B5" }}
                  >
                    {ready ? "available" : "on loan"}
                  </span>
                </a>
              </motion.li>
            );
          })
        ) : sync.status === "offline" ? (
          <li className="rounded-xl border-2 border-[#1a1a1a] bg-white/60 px-3 py-3 text-sm font-bold">
            Can&apos;t reach the shelf right now.{" "}
            <a href={TILLNITE_URL} target="_blank" rel="noopener noreferrer" className="underline">
              Peek inside Tillnite
            </a>
          </li>
        ) : (
          [0, 1, 2].map((i) => <li key={i} className="h-[52px] rounded-xl border-2 border-[#1a1a1a]/30 bg-white/40 animate-pulse" />)
        )}
      </ul>
    </motion.div>
  );
}

function TillniteSection() {
  const ref = useRef<HTMLElement>(null);
  // Only keep syncing while the section is (nearly) on screen
  const inView = useInView(ref, { margin: "300px 0px 300px 0px" });
  const sync = useTillniteShelf(inView);
  const stats = useMemo(() => (sync.data ? shelfStats(sync.data.books) : null), [sync.data]);

  return (
    <section ref={ref} className="relative py-32 px-6 overflow-hidden" style={{ backgroundColor: C.paper }}>
      <ScatteredDecor offset={8} />
      <div className="relative z-10 max-w-6xl mx-auto grid lg:grid-cols-[1fr_1.2fr] gap-12 items-start">
        <Reveal delay={0.2}>
          <Tilt>
            <TillniteShelfCard sync={sync} stats={stats} />
          </Tilt>
        </Reveal>
        <div>
          <PopIn>
            <span className="inline-flex items-center gap-2 px-4 py-1.5 mb-6 rounded-full font-bold text-xs border-[2px] border-[#1a1a1a] uppercase tracking-wider" style={{ backgroundColor: C.red, color: C.paper }}>
              Library
            </span>
          </PopIn>
          <RevealHeading className="text-[clamp(2.5rem,8vw,6rem)] font-black leading-[0.9] tracking-tighter mb-6">
            <span style={{ color: C.ink }}>
              <Words text="Tillnite" />
            </span>{" "}
            <span className="font-black" style={{ color: C.pink }}>
              <Words text="Studio." />
            </span>
          </RevealHeading>
          <Reveal delay={0.2}>
            <p className="text-xl md:text-2xl font-bold mb-6 leading-snug">My little home library, now online, and yes, you can actually borrow stuff.</p>
          </Reveal>
          <Reveal delay={0.3}>
            <p className="text-lg leading-relaxed text-[#1a1a1a]/80 mb-4">
              Tillnite is where my rabbit holes live rent free:{" "}
              <Marker color={C.lime}>{stats ? `${stats.total} real books` : "real books"}</Marker>{" "}
              off my own shelves, sorted into four reading moods. You{" "}
              <span className="font-bold" style={{ color: C.blue }}>login</span>, pick a mood, send a{" "}
              <span className="font-bold" style={{ color: C.pink }}>borrow</span> request, and once I OK it the book is yours for {LOAN_DAYS} days. Then you{" "}
              <span className="font-bold" style={{ color: C.red }}>return</span> it. Like a real library, minus the late-fee guilt trip.
            </p>
          </Reveal>
          <Reveal delay={0.4}>
            <p className="text-lg leading-relaxed text-[#1a1a1a]/80 mb-8">
              The shelf on that card is the same one, synced live: if it says{" "}
              <Marker color={C.lime}>available</Marker>, it&apos;s actually sitting there waiting for you. The name? Most of it gets built{" "}
              <span className="font-bold" style={{ color: C.red }}>till nite</span>, way past closing time.
            </p>
          </Reveal>
          <Reveal delay={0.5}>
            <Magnetic>
              <motion.a whileHover={{ x: 6, y: -3 }} whileTap={{ scale: 0.96 }} href={TILLNITE_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-3 px-8 py-4 rounded-full font-bold text-base border-[3px] border-[#1a1a1a] shadow-[5px_5px_0_0_#1a1a1a] transition-shadow hover:shadow-[8px_8px_0_0_#1a1a1a]" style={{ backgroundColor: C.pink, color: C.ink }}>
                Enter the library
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M7 17L17 7M17 7H7M17 7V17" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </motion.a>
            </Magnetic>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/* =========================================================
   FOOTER — staggered socials, draggable stickers, back to top
========================================================= */
const SOCIALS = [
  { label: "Instagram", href: "https://instagram.com/alataasss", bg: C.pink },
  { label: "Twitter", href: "https://twitter.com/alataasss", bg: C.blue },
  { label: "X", href: "https://x.com/alataasss", bg: C.ink },
  { label: "Threads", href: "https://www.threads.net/@alataasss", bg: C.paper },
  { label: "Gmail", href: "mailto:alataasss@gmail.com", bg: C.red },
  { label: "GitHub", href: "https://github.com/alataasss", bg: "#FFD400" },
  { label: "Vercel", href: "https://vercel.com/alataasss", bg: "#05A552" },
];

const STICKERS = [
  { src: "/3.svg", pos: "left-3 top-4 sm:left-10 sm:top-8", size: "w-14 sm:w-24", rotate: -12 },
  { src: "/7.svg", pos: "right-3 top-6 sm:right-12 sm:top-10", size: "w-12 sm:w-20", rotate: 10 },
  { src: "/9.svg", pos: "right-4 bottom-8 sm:right-16 sm:bottom-10", size: "w-12 sm:w-20", rotate: -6 },
];

const SOCIAL_ITEM = (i: number): Variants => ({
  hidden: { opacity: 0, y: 40, scale: 0.7, rotate: ((i * 37) % 24) - 12 },
  show: { opacity: 1, y: 0, scale: 1, rotate: 0, transition: { type: "spring", stiffness: 380, damping: 15 } },
});

function SiteFooter() {
  const ref = useRef<HTMLElement>(null);
  return (
    <footer ref={ref} className="relative pt-20 pb-10 px-6 border-t-[3px] border-[#1a1a1a] overflow-hidden" style={{ backgroundColor: C.lime }}>
      <ScatteredDecor offset={1} />

      {/* stickers you can throw around */}
      {STICKERS.map((st, i) => (
        <motion.img
          key={st.src}
          src={st.src}
          alt=""
          aria-hidden
          draggable={false}
          drag
          dragConstraints={ref}
          dragElastic={0.25}
          dragTransition={{ bounceStiffness: 300, bounceDamping: 14 }}
          initial={{ scale: 0, rotate: st.rotate - 40 }}
          whileInView={{ scale: 1, rotate: st.rotate }}
          viewport={{ once: true }}
          transition={{ type: "spring", stiffness: 300, damping: 14, delay: 0.3 + i * 0.12 }}
          whileHover={{ scale: 1.1, rotate: st.rotate + 8 }}
          whileDrag={{ scale: 1.25, rotate: 0, cursor: "grabbing" }}
          className={`absolute z-20 h-auto cursor-grab touch-none select-none ${st.pos} ${st.size}`}
        />
      ))}

      <div className="relative z-10 max-w-5xl mx-auto text-center">
        <RevealHeading as="h3" className="text-[clamp(2rem,6vw,4rem)] font-black mb-3 tracking-tighter">
          <span style={{ color: C.ink }}>
            <Words text="Built slowly." />
          </span>{" "}
          <span className="font-black" style={{ color: C.red }}>
            <Words text="Written honestly." />
          </span>
        </RevealHeading>
        <Reveal delay={0.1}>
          <p className="text-lg mb-10 max-w-xl mx-auto">Still figuring things out.</p>
        </Reveal>

        <motion.div
          className="flex flex-wrap justify-center gap-3 mb-12"
          initial="hidden"
          whileInView="show"
          viewport={{ once: true, margin: "-40px" }}
          variants={{ hidden: {}, show: { transition: { staggerChildren: 0.07, delayChildren: 0.15 } } }}
        >
          {SOCIALS.map((so, i) => (
            <Magnetic key={so.label}>
              <motion.a
                href={so.href}
                target="_blank"
                rel="noopener noreferrer"
                variants={SOCIAL_ITEM(i)}
                whileHover={{ y: -4, rotate: -2 }}
                whileTap={{ scale: 0.95 }}
                className="inline-block px-6 py-3 rounded-full font-bold text-sm border-[3px] border-[#1a1a1a] shadow-[4px_4px_0_0_#1a1a1a] transition-shadow hover:shadow-[6px_6px_0_0_#1a1a1a]"
                style={{ backgroundColor: so.bg, color: [C.blue, C.red, C.ink, "#05A552"].includes(so.bg) ? C.paper : C.ink }}
              >
                {so.label}
              </motion.a>
            </Magnetic>
          ))}
        </motion.div>

        <PopIn delay={0.2} className="mb-6">
          <motion.button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
            whileHover={{ y: -4 }}
            whileTap={{ scale: 0.92 }}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-full font-black text-xs uppercase tracking-wider border-[3px] border-[#1a1a1a] shadow-[4px_4px_0_0_#1a1a1a] bg-white"
          >
            back to top
            <motion.span animate={{ y: [0, -4, 0] }} transition={{ duration: 1.2, repeat: Infinity, ease: "easeInOut" }}>
              ↑
            </motion.span>
          </motion.button>
        </PopIn>

        <p className="font-mono text-[10px] opacity-60 mb-3">psst · the stickers are draggable</p>
        <p className="text-xs font-bold opacity-70">© {new Date().getFullYear()} ALI ALATAS · ALL RIGHTS RESERVED</p>
      </div>
    </footer>
  );
}

/* =========================================================
   MAIN PAGE
========================================================= */
// the yellow "of" box wipes in before the text settles
const OF_BOX: Variants = {
  hidden: { scaleX: 0, opacity: 0 },
  show: { scaleX: 1, opacity: 1, transition: { type: "spring", stiffness: 300, damping: 22 } },
};

export default function Home() {
  const { scrollYProgress } = useScroll();
  const heroScale = useTransform(scrollYProgress, [0, 0.15], [1, 0.96]);
  const heroOpacity = useTransform(scrollYProgress, [0, 0.12], [1, 0.5]);
  const { px, py } = usePointerParallax();

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative" style={{ backgroundColor: C.bg }}>
        <ScrollProgress />
        <EyeCursor />
        <BouncingProfile />

        {/* ============ HERO / PREFACE ============ */}
        <section className="relative min-h-screen flex items-center justify-center px-6 overflow-hidden">
          <Depth px={px} py={py} depth={-36} className="absolute inset-0">
            <ScatteredDecor offset={0} />
          </Depth>
          <motion.div style={{ scale: heroScale, opacity: heroOpacity }} className="relative z-10 max-w-4xl mx-auto text-center">
            <Depth px={px} py={py} depth={-22}>
              <PopIn>
                <span className="inline-flex items-center gap-2 px-5 py-2 mb-8 rounded-full font-bold text-sm border-[3px] border-[#1a1a1a] shadow-[4px_4px_0_0_#1a1a1a] tracking-wide uppercase" style={{ backgroundColor: C.lime }}>
                  Preface
                </span>
              </PopIn>
            </Depth>

            <Depth px={px} py={py} depth={26}>
              <motion.h1 className="text-[clamp(2.6rem,9vw,6.5rem)] font-black leading-[0.95] tracking-tighter mb-3" initial="hidden" animate="show" variants={STAGGER}>
                <span className="block" style={{ color: C.ink }}>
                  <Words text="In Pursuit" />
                </span>
                <span className="block">
                  <motion.span variants={OF_BOX} className="inline-block px-2 sm:px-3 rounded-md leading-none align-baseline origin-left" style={{ backgroundColor: "#FFD400", color: C.ink }}>
                    of
                  </motion.span>{" "}
                  <span style={{ color: "#05A552" }}>
                    <Letters text="Polymathy" />
                  </span>
                </span>
              </motion.h1>
            </Depth>

            <Depth px={px} py={py} depth={14}>
              <Reveal delay={0.7}>
                <p className="font-black text-base md:text-lg tracking-tight mb-8" style={{ color: C.ink }}>
                  by Ali Alatas, M.Sc.
                </p>
              </Reveal>
            </Depth>

            <Depth px={px} py={py} depth={7}>
              <Reveal delay={0.8}>
                <p className="text-lg md:text-xl max-w-2xl mx-auto leading-relaxed text-[#1a1a1a]/80 mb-5">
                  This is an open notebook kept by{" "}
                  <span className="font-bold" style={{ color: C.blue }}>me</span>.
                  By profession I work in faith; by curiosity I wander into science, art, culture, and technology, and whatever rabbit hole seems worth exploring.
                </p>
              </Reveal>

              <Reveal delay={0.9}>
                <p className="text-base md:text-lg max-w-2xl mx-auto leading-relaxed text-[#1a1a1a]/70">
                  It isn&apos;t a portfolio. It&apos;s a place for ideas, books, conversations, and the questions that keep following me around.{" "}
                  <span className="font-bold" style={{ color: C.red }}>The good stuff usually happens in the spaces between things.</span>
                </p>
              </Reveal>
            </Depth>

            <motion.button
              type="button"
              aria-label="Scroll to the Polymath's Note"
              onClick={() => document.getElementById("note")?.scrollIntoView({ behavior: "smooth" })}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, y: [0, 14, 0] }}
              transition={{ opacity: { delay: 1.2 }, y: { duration: 1.8, repeat: Infinity } }}
              whileHover={{ scale: 1.12 }}
              whileTap={{ scale: 0.9 }}
              className="mt-14 inline-flex flex-col items-center gap-2"
            >
              <span className="text-xs font-bold tracking-widest uppercase">Scroll</span>
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke={C.ink} strokeWidth="2.5">
                <path d="M12 5v14M19 12l-7 7-7-7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </motion.button>
          </motion.div>
        </section>

        <Marquee text="THE POLYMATH'S NOTE" color={C.ink} bg={C.lime} />

        {/* ============ THE POLYMATH'S NOTE ============ */}
        <section id="note" className="relative py-32 px-6 overflow-hidden">
          <ScatteredDecor offset={2} />
          <div className="relative z-10 max-w-6xl mx-auto">
            <PopIn>
              <span className="inline-flex items-center gap-2 px-4 py-1.5 mb-6 rounded-full font-bold text-xs border-[2px] border-[#1a1a1a] uppercase tracking-wider" style={{ backgroundColor: C.pink, color: C.ink }}>
                Essays
              </span>
            </PopIn>
            <RevealHeading className="text-[clamp(2.5rem,8vw,6rem)] font-black leading-[0.9] tracking-tighter mb-4 max-w-4xl">
              <span style={{ color: C.ink }}>
                <Words text="The" />{" "}
              </span>
              <span className="font-black" style={{ color: C.red }}>
                <Words text="Polymath's" />
              </span>{" "}
              <span style={{ color: C.blue }}>
                <Words text="Note." />
              </span>
            </RevealHeading>
            <Reveal delay={0.2}>
              <p className="text-2xl md:text-3xl font-bold mb-8 max-w-3xl" style={{ color: C.ink }}>
                I&apos;ve literally never been the &ldquo;pick one thing and stick to it&rdquo; type.
              </p>
            </Reveal>
            <div className="grid md:grid-cols-2 gap-10 max-w-5xl">
              <Parallax speed={16}>
                <Reveal delay={0.3}>
                  <p className="text-lg leading-relaxed text-[#1a1a1a]/80">
                    My brain runs like <CountUp to={47} className="font-bold" /> tabs open at once: faith in one, some random physics rabbit hole in another, a design idea, a half-finished thought about a book I read at 2am, and a question I genuinely cannot stop thinking about.{" "}
                    <Marker color={C.lime}>That chaos is the whole vibe.</Marker>{" "}
                    The writing here doesn&apos;t start because I have the answer. It starts because something quietly refuses to leave me alone, and honestly that&apos;s usually the good stuff.
                  </p>
                </Reveal>
              </Parallax>
              <Parallax speed={40}>
                <Reveal delay={0.4}>
                  <p className="text-lg leading-relaxed text-[#1a1a1a]/80">
                    So this is basically my brain in public: notes, books, late-night thoughts, conversations I didn&apos;t want to lose, and ideas that are still a little undercooked.{" "}
                    <span className="font-bold" style={{ color: C.red }}>Some stay tiny. Some level up into full essays.</span>{" "}
                    Some never become anything clean at all, and i&apos;ve made peace with that. No pressure to be polished here, just curiosity doing its thing out loud, in real time, for whoever&apos;s reading.
                  </p>
                </Reveal>
              </Parallax>
            </div>
          </div>
        </section>

        <Marquee text="THE MAP" color={C.paper} bg={C.red} />

        {/* ============ THE MAP ============ */}
        <section className="relative py-32 px-6 overflow-hidden" style={{ backgroundColor: C.paper }}>
          <ScatteredDecor offset={4} />
          <div className="relative z-10 max-w-7xl mx-auto grid lg:grid-cols-2 gap-16 items-start">
            <div>
              <PopIn>
                <span className="inline-flex items-center gap-2 px-4 py-1.5 mb-6 rounded-full font-bold text-xs border-[2px] border-[#1a1a1a] uppercase tracking-wider" style={{ backgroundColor: C.blue, color: C.paper }}>
                  Cartography of Curiosity
                </span>
              </PopIn>
              <RevealHeading className="text-[clamp(2.5rem,7vw,5rem)] font-black leading-[0.95] tracking-tighter mb-6">
                <span style={{ color: C.ink }}>
                  <Words text="The" />{" "}
                </span>
                <span className="font-black" style={{ color: C.pink }}>
                  <Words text="Map." />
                </span>
              </RevealHeading>
              <Reveal delay={0.2}>
                <p className="text-xl md:text-2xl font-bold mb-6 leading-snug">basically a live heatmap of whatever my brain is obsessed with rn.</p>
              </Reveal>
              <Reveal delay={0.3}>
                <p className="text-base md:text-lg leading-relaxed text-[#1a1a1a]/80 mb-4">
                  ok so picture my head as one of those <Marker color={C.lime}>weather radar things</Marker>, except instead of storms it&apos;s tracking{" "}
                  <span className="font-bold" style={{ color: "#05A552" }}>faith, fiqh, sufism, theology</span> glowing in the center, then big ideas, history, academia and research lighting up right next to them.
                </p>
              </Reveal>
              <Reveal delay={0.4}>
                <p className="text-base md:text-lg leading-relaxed text-[#1a1a1a]/80 mb-4">
                  the hotter the patch, the more it&apos;s living in my head this week. teaching, community, social stuff, project drops, art, lit, culture, science, they&apos;re all{" "}
                  <span className="font-bold" style={{ color: C.blue }}>on the map at the same time</span>. no main character, no side quests. everything&apos;s kinda the main thing.
                </p>
              </Reveal>
              <Reveal delay={0.5}>
                <p className="text-base md:text-lg leading-relaxed text-[#1a1a1a]/80">
                  and yeah it&apos;s always shifting. some patches cool down, new ones spike out of nowhere bc i read one unhinged sentence at 2am. that&apos;s the whole vibe:{" "}
                  <span className="font-bold" style={{ color: C.red }}>curiosity that genuinely refuses to pick a lane.</span>
                </p>
              </Reveal>
            </div>
            <Parallax speed={24}>
              <Reveal delay={0.2}>
                <div className="relative">
                  <RadarMap />
                  <div className="mt-4 text-center">
                    <span className="text-xs font-bold tracking-widest uppercase opacity-60">⟢ live heatmap · tap to lock it</span>
                  </div>
                </div>
              </Reveal>
            </Parallax>
          </div>
        </section>

        <Marquee text="LOGBOOK" color={C.ink} bg={C.pink} />

        {/* ============ LOGBOOK ============ */}
        <LogbookSection />

        <Marquee text="TILLNITE STUDIO" color={C.paper} bg={C.blue} />

        <TillniteSection />

        {/* ============ FOOTER ============ */}
        <SiteFooter />
      </div>
    </MotionConfig>
  );
}
