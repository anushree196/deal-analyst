"use client";

// Subtle scroll-in motion. With prefers-reduced-motion the content renders in place, unanimated.
import { motion, useReducedMotion, type HTMLMotionProps } from "motion/react";

const EASE = [0.22, 1, 0.36, 1] as const;

type RevealProps = HTMLMotionProps<"div"> & { delay?: number; y?: number; once?: boolean };

/** Fades and lifts its children in when they scroll into view. */
export function Reveal({ delay = 0, y = 14, once = true, children, ...rest }: RevealProps) {
  const reduce = useReducedMotion();
  if (reduce) return <motion.div {...rest}>{children}</motion.div>;
  return (
    <motion.div
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once, margin: "0px 0px -60px 0px" }}
      transition={{ duration: 0.6, ease: EASE, delay }}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

/** A parent whose <StaggerItem> children appear one after another. */
export function Stagger({ children, gap = 0.08, ...rest }: HTMLMotionProps<"div"> & { gap?: number }) {
  const reduce = useReducedMotion();
  if (reduce) return <motion.div {...rest}>{children}</motion.div>;
  return (
    <motion.div
      initial="hidden"
      whileInView="show"
      viewport={{ once: true, margin: "0px 0px -60px 0px" }}
      variants={{ hidden: {}, show: { transition: { staggerChildren: gap } } }}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({ children, ...rest }: HTMLMotionProps<"div">) {
  const reduce = useReducedMotion();
  if (reduce) return <motion.div {...rest}>{children}</motion.div>;
  return (
    <motion.div
      variants={{ hidden: { opacity: 0, y: 12 }, show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE } } }}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

/** A horizontal bar that grows to `value` (0–1). Plain CSS, so it renders before JS loads. */
export function GrowBar({ value, className = "bg-primary", delay = 0 }: { value: number; className?: string; delay?: number }) {
  return <div className={`bar-grow h-full rounded-full ${className}`} style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%`, animationDelay: `${delay}s` }} />;
}

/** Fades page content in on mount. CSS only, so server-rendered pages never wait for JS. */
export function FadeIn({ children, className = "", style }: { children: React.ReactNode; className?: string; style?: React.CSSProperties }) {
  return (
    <div className={`rise-in ${className}`} style={style}>
      {children}
    </div>
  );
}
