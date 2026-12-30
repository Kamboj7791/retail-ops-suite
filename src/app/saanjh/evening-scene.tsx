"use client";

import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { type ReactNode, useEffect, useRef } from "react";
import styles from "./evening-scene.module.scss";
import terrace from "./terrace.module.scss";

/** The same condition as in the stylesheet. Without it the pictures stay side by side. */
const MOTION = "(prefers-reduced-motion: no-preference) and (scripting: enabled)";

/** Finds the three pictures, or their three captions, inside this scene. */
const three = (selector: string) => gsap.utils.toArray(selector) as [HTMLElement, HTMLElement, HTMLElement];

/**
 * "The sun goes down, and the lamp comes up." The children are the three pictures of the
 * evening, and the lamp. The stylesheet stacks the pictures and keeps them on screen with
 * `position: sticky`; this only moves a timeline along with the scroll position, so
 * scrolling itself stays the browser's own.
 */
export function EveningScene({ children }: { children: ReactNode }) {
  const track = useRef<HTMLDivElement>(null);

  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger);
    const media = gsap.matchMedia(track);
    media.add(MOTION, () => {
      const [, dusk, night] = three(`.${terrace.terrace}`);
      const [first, second, third] = three(`.${styles.caption}`);
      const show = { opacity: 1, y: 0, duration: 0.8 };
      const hide = { opacity: 0, y: -24, duration: 0.6 };
      // From where the sun starts to just below the horizon, measured again after a resize.
      const sunset = (_: number, sun: HTMLElement) => sun.parentElement!.clientHeight - sun.offsetTop;

      // Times are parts of the scroll distance, 10 in all.
      gsap
        .timeline({
          defaults: { ease: "none" },
          scrollTrigger: { trigger: track.current, start: "top top", end: "bottom bottom", scrub: 0.4, invalidateOnRefresh: true },
        })
        .fromTo(first, { opacity: 0, y: 24 }, show, 0.4)
        .to(`.${terrace.sun}`, { y: sunset, duration: 6, ease: "sine.in" }, 0)
        .to(`.${terrace.kite}`, { x: 50, y: -60, duration: 7 }, 0)
        .to(first, hide, 2.5)
        .to(dusk, { opacity: 1, duration: 2.4 }, 2)
        .fromTo(second, { opacity: 0, y: 24 }, show, 3.9)
        .to(`.${styles.lamp}`, { "--light": 1, duration: 5, ease: "sine.inOut" }, 3.4)
        .to(second, hide, 6)
        .to(night, { opacity: 1, duration: 2.4 }, 5.6)
        .fromTo(third, { opacity: 0, y: 24 }, show, 7.4)
        .to({}, { duration: 1.6 }, 8.4);
    });
    return () => media.revert();
  }, []);

  return (
    <div ref={track} className={styles.track}>
      <div className={styles.stage}>{children}</div>
    </div>
  );
}
