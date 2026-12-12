"use client";

/* =========================================================
   MOTION KIT — reusable framer-motion pieces for the landing
   page. Everything respects the brand (thick ink borders,
   lime / pink / red / blue) and the visitor's reduced-motion
   setting (the page is wrapped in <MotionConfig reducedMotion="user">).
========================================================= */
import { Fragment, useEffect, useRef, type ReactNode } from "react";
import {
  animate,
  motion,
  useAnimationFrame,
  useInView,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  useVelocity,
  type MotionValue,
  type Variants,
} from "framer-motion";

const INK = "#1a1a1a";
const EASE_OUT = [0.16, 1, 0.3, 1] as const;

/* ---------- scroll progress bar (top of the page) ---------- */
export function ScrollProgress() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 140, damping: 26, restDelta: 0.001 });
  return (
    <motion.div
      aria-hidden
      className="fixed top-0 left-0 right-0 h-[5px] z-[95] origin-left pointer-events-none"
      style={{ scaleX, background: "linear-gradient(90deg, #CEEF32, #FF78E5, #FF2D01, #0395FF)" }}
    />
  );
}

/* ---------- staggered headings ---------- */
/** Put on the heading: children animate in one after another. */
export const STAGGER: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.08, delayChildren: 0.05 } },
};

const WORD: Variants = {
  hidden: { y: "115%", rotate: 7 },
  show: { y: "0%", rotate: 0, transition: { type: "spring", stiffness: 240, damping: 24 } },
};

/** Words rise from behind a mask. Use inside a STAGGER parent. */
export function Words({ text }: { text: string }) {
  const words = text.split(" ");
  return (
    <>
      {words.map((w, i) => (
        <Fragment key={`${w}-${i}`}>
          <span className="inline-block overflow-hidden align-bottom py-[0.14em] -my-[0.14em]">
            <motion.span className="inline-block origin-bottom-left" variants={WORD}>
              {w}
            </motion.span>
          </span>
          {i < words.length - 1 ? " " : null}
        </Fragment>
      ))}
    </>
  );
}

const LETTERS: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.045 } } };
const LETTER: Variants = {
  hidden: { y: "70%", opacity: 0, scale: 0.4, rotate: -14 },
  show: { y: "0%", opacity: 1, scale: 1, rotate: 0, transition: { type: "spring", stiffness: 420, damping: 14 } },
};

/** Letters bounce in one by one, and wobble when hovered. Use inside a STAGGER parent. */
export function Letters({ text }: { text: string }) {
  return (
    <motion.span className="inline-block whitespace-nowrap" variants={LETTERS} aria-label={text}>
      {text.split("").map((ch, i) => (
        <motion.span
          key={i}
          aria-hidden
          className="inline-block cursor-default"
          variants={LETTER}
          whileHover={{ y: -12, rotate: i % 2 ? 10 : -10, scale: 1.12, transition: { type: "spring", stiffness: 500, damping: 10 } }}
        >
          {ch}
        </motion.span>
      ))}
    </motion.span>
  );
}

/** A heading that staggers its <Words>/<Letters> in when it scrolls into view. */
export function RevealHeading({
  as = "h2",
  className,
  children,
}: {
  as?: "h1" | "h2" | "h3";
  className?: string;
  children: ReactNode;
}) {
  const Tag = motion[as];
  return (
    <Tag className={className} initial="hidden" whileInView="show" viewport={{ once: true, margin: "-80px" }} variants={STAGGER}>
      {children}
    </Tag>
  );
}

/* ---------- highlighter marker ---------- */
/** Inline highlight that gets "drawn" across the text (wraps across lines too). */
export function Marker({ color, children, delay = 0.25, className = "" }: { color: string; children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.span
      className={`px-1.5 font-semibold ${className}`}
      style={{ backgroundImage: `linear-gradient(${color}, ${color})`, backgroundRepeat: "no-repeat", backgroundPosition: "0 0" }}
      initial={{ backgroundSize: "0% 100%" }}
      whileInView={{ backgroundSize: "100% 100%" }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.9, delay, ease: [0.65, 0, 0.35, 1] }}
    >
      {children}
    </motion.span>
  );
}

/* ---------- count-up number ---------- */
export function CountUp({ to, duration = 1.6, className }: { to: number; duration?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-60px" });
  const value = useMotionValue(to);
  const rounded = useTransform(value, (v) => Math.round(v));
  const reduce = useReducedMotion();
  useEffect(() => {
    if (reduce) return;
    if (!inView) {
      value.set(0);
      return;
    }
    const c = animate(value, to, { duration, ease: EASE_OUT });
    return () => c.stop();
  }, [inView, reduce, to, duration, value]);
  return (
    <motion.span ref={ref} className={`tabular-nums ${className ?? ""}`}>
      {rounded}
    </motion.span>
  );
}

/* ---------- pop-in (badges, chips) ---------- */
export function PopIn({ children, delay = 0, className = "" }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, scale: 0.5, rotate: -10, y: 20 }}
      whileInView={{ opacity: 1, scale: 1, rotate: 0, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ type: "spring", stiffness: 420, damping: 16, delay }}
    >
      <motion.div className="inline-block" whileHover={{ rotate: [0, -4, 4, -2, 0], transition: { duration: 0.5 } }}>
        {children}
      </motion.div>
    </motion.div>
  );
}

/* ---------- magnetic hover (buttons) ---------- */
export function Magnetic({ children, strength = 0.3, className = "" }: { children: ReactNode; strength?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const x = useSpring(0, { stiffness: 260, damping: 16, mass: 0.4 });
  const y = useSpring(0, { stiffness: 260, damping: 16, mass: 0.4 });
  return (
    <motion.span
      ref={ref}
      className={`inline-block ${className}`}
      style={{ x, y }}
      onPointerMove={(e) => {
        if (e.pointerType !== "mouse" || !ref.current) return;
        const r = ref.current.getBoundingClientRect();
        x.set((e.clientX - (r.left - x.get() + r.width / 2)) * strength);
        y.set((e.clientY - (r.top - y.get() + r.height / 2)) * strength);
      }}
      onPointerLeave={() => {
        x.set(0);
        y.set(0);
      }}
    >
      {children}
    </motion.span>
  );
}

/* ---------- 3D tilt (cards) ---------- */
export function Tilt({ children, max = 7, className = "" }: { children: ReactNode; max?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const rotateX = useSpring(0, { stiffness: 180, damping: 18 });
  const rotateY = useSpring(0, { stiffness: 180, damping: 18 });
  return (
    <div className={className} style={{ perspective: 1100 }}>
      <motion.div
        ref={ref}
        style={{ rotateX, rotateY, transformStyle: "preserve-3d" }}
        onPointerMove={(e) => {
          if (e.pointerType !== "mouse" || !ref.current) return;
          const r = ref.current.getBoundingClientRect();
          rotateY.set(((e.clientX - r.left) / r.width - 0.5) * max * 2);
          rotateX.set(-((e.clientY - r.top) / r.height - 0.5) * max * 2);
        }}
        onPointerLeave={() => {
          rotateX.set(0);
          rotateY.set(0);
        }}
      >
        {children}
      </motion.div>
    </div>
  );
}

/* ---------- scroll parallax ---------- */
/** Drifts its children `speed` px against the scroll while it crosses the viewport. */
export function Parallax({ children, speed = 40, className = "" }: { children: ReactNode; speed?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], [speed, -speed]);
  return (
    <motion.div ref={ref} className={className} style={{ y }}>
      {children}
    </motion.div>
  );
}

/* ---------- pointer parallax (hero layers) ---------- */
export function usePointerParallax() {
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  useEffect(() => {
    if (!window.matchMedia("(pointer: fine)").matches) return;
    const onMove = (e: PointerEvent) => {
      mx.set(e.clientX / window.innerWidth - 0.5);
      my.set(e.clientY / window.innerHeight - 0.5);
    };
    window.addEventListener("pointermove", onMove);
    return () => window.removeEventListener("pointermove", onMove);
  }, [mx, my]);
  return {
    px: useSpring(mx, { stiffness: 70, damping: 18 }),
    py: useSpring(my, { stiffness: 70, damping: 18 }),
  };
}

/** A layer that shifts with the pointer; bigger `depth` = closer to the viewer. */
export function Depth({ px, py, depth, children, className = "" }: { px: MotionValue<number>; py: MotionValue<number>; depth: number; children: ReactNode; className?: string }) {
  const x = useTransform(px, (v) => v * depth);
  const y = useTransform(py, (v) => v * depth);
  return (
    <motion.div className={className} style={{ x, y }}>
      {children}
    </motion.div>
  );
}

/* ---------- scroll-velocity marquee ---------- */
const wrap = (min: number, max: number, v: number) => {
  const r = max - min;
  return ((((v - min) % r) + r) % r) + min;
};

/**
 * Drifts on its own, speeds up with scroll speed, flips direction when you
 * scroll back up, and leans (skews) into fast scrolls.
 */
export function Marquee({ text, color, bg, speed = 2 }: { text: string; color: string; bg: string; speed?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: "100px 0px" });
  const reduce = useReducedMotion();
  const baseX = useMotionValue(0);
  const { scrollY } = useScroll();
  const velocity = useSpring(useVelocity(scrollY), { damping: 50, stiffness: 400 });
  const boost = useTransform(velocity, [0, 1000], [0, 4], { clamp: false });
  const skewX = useTransform(velocity, [-2500, 2500], [10, -10]);
  const x = useTransform(baseX, (v) => `${wrap(-50, 0, v)}%`);
  const direction = useRef(-1);

  useAnimationFrame((_, delta) => {
    if (!inView || reduce) return;
    const b = boost.get();
    if (b < 0) direction.current = 1;
    else if (b > 0) direction.current = -1;
    const move = direction.current * speed * (delta / 1000) * (1 + Math.abs(b));
    baseX.set(baseX.get() + move);
  });

  return (
    <div ref={ref} className="overflow-hidden border-y-[3px] py-3" style={{ backgroundColor: bg, borderColor: INK }}>
      <motion.div className="flex whitespace-nowrap will-change-transform" style={{ x, skewX }}>
        {[...Array(8)].map((_, i) => (
          <span key={i} className="text-3xl md:text-5xl font-black tracking-tight px-10" style={{ color }}>
            {text}
          </span>
        ))}
      </motion.div>
    </div>
  );
}
