import { useId } from "react";
import styles from "./lamp.module.scss";

/**
 * The lamp, drawn for this page: a glass disc standing in a metal base, under a handle.
 * Two inherited CSS properties control it: `--light` from 0 (lowered, off) to 1 (raised,
 * full), and `--metal`, `--metal-light` and `--metal-dark` for the finish. `showTravel`
 * outlines how far up the disc can go.
 */
export function Lamp({ title, showTravel = false, className = "" }: { title?: string; showTravel?: boolean; className?: string }) {
  const id = useId();
  const fill = (name: string) => `url(#${id}${name})`;

  return (
    <svg viewBox="0 0 240 292" className={`${styles.lamp} ${className}`} role={title ? "img" : undefined} aria-label={title} aria-hidden={!title}>
      <defs>
        <radialGradient id={`${id}halo`}>
          <stop offset="0.25" stopColor="#ffe9c4" stopOpacity="0.75" />
          <stop offset="0.6" stopColor="#ffc9a0" stopOpacity="0.2" />
          <stop offset="1" stopColor="#ffc9a0" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${id}lit`} cx="0.5" cy="0.55" r="0.55">
          <stop offset="0" stopColor="#fffaf0" />
          <stop offset="0.6" stopColor="#ffeccb" />
          <stop offset="1" stopColor="#ffd0a1" />
        </radialGradient>
        <linearGradient id={`${id}glass`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fffdfa" />
          <stop offset="1" stopColor="#ddcfd0" />
        </linearGradient>
        <linearGradient id={`${id}metal`}>
          <stop offset="0" className={styles.metalDark} />
          <stop offset="0.24" className={styles.metalLight} />
          <stop offset="0.5" className={styles.metal} />
          <stop offset="1" className={styles.metalDark} />
        </linearGradient>
      </defs>

      <ellipse cx="120" cy="280" rx="86" ry="5" className={styles.shadow} />
      <path d="M46 214V134a74 74 0 0 1 148 0v80" stroke={fill("metal")} className={styles.handle} />
      {showTravel ? <path d="M56 152a64 64 0 0 1 128 0v60M56 152v60" className={styles.travel} /> : null}
      <g className={styles.disc}>
        <circle cx="120" cy="152" r="140" fill={fill("halo")} className={styles.glow} />
        <circle cx="120" cy="152" r="64" fill={fill("glass")} />
        <circle cx="120" cy="152" r="64" fill={fill("lit")} className={styles.glow} />
        {/* The bevelled edge makes it a flat disc and not a ball. */}
        <circle cx="120" cy="152" r="62.5" className={styles.edge} />
        <circle cx="120" cy="152" r="55" className={styles.bevel} />
      </g>
      <path d="M30 212h180v24a36 36 0 0 1-36 36H66a36 36 0 0 1-36-36Z" fill={fill("metal")} />
      <path d="M72 272h96v7H72Z" className={styles.foot} />
      <path d="M30 212h180v6H30Z" className={styles.rim} />
      <path d="M54 212h132v3H54Z" className={styles.slot} />
      <path d="M54 212h132v3H54Z" className={`${styles.spill} ${styles.glow}`} />
    </svg>
  );
}
