"use client";

import { type CSSProperties, type ReactNode, useState } from "react";
import styles from "./lamp-dimmer.module.scss";

/** From the specifications: 40 hours at the lowest light and 6 at the highest. */
function hoursPerCharge(light: number) {
  return Math.round(240 / (6 + 34 * light));
}

/** Lets visitors do what the lamp is about: lift the disc, and it gets brighter. The lamp is the child. */
export function LampDimmer({ className, children }: { className?: string; children: ReactNode }) {
  const [percent, setPercent] = useState(35);
  const reading = percent === 0 ? "Off" : `About ${hoursPerCharge(percent / 100)} hours per charge`;

  return (
    <div className={className} style={{ "--light": percent / 100 } as CSSProperties}>
      {children}
      <div className={styles.control}>
        <label htmlFor="disc-height">Lift the disc</label>
        <span aria-hidden="true">{reading}</span>
        <input
          id="disc-height"
          type="range"
          min={0}
          max={100}
          step={5}
          value={percent}
          aria-valuetext={`${percent}% up. ${reading}`}
          onChange={(event) => setPercent(Number(event.target.value))}
        />
      </div>
    </div>
  );
}
