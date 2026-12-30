import type { ReactNode } from "react";
import styles from "./terrace.module.scss";

export type Time = "day" | "dusk" | "night";

/** Rooftops at one time of the evening, with a terrace wall in front. The children stand on the wall. */
export function Terrace({ time, className = "", children }: { time: Time; className?: string; children: ReactNode }) {
  return (
    <div className={`${styles.terrace} ${styles[time]} ${className}`}>
      <div className={styles.view} aria-hidden="true">
        <div className={styles.sun} />
        <svg className={styles.stars} viewBox="0 0 600 300" preserveAspectRatio="xMidYMin slice">
          <path d="M40 60h0M118 24h0M170 110h0M236 48h0M301 88h0M352 22h0M418 70h0M470 128h0M520 38h0M572 92h0M86 150h0M262 160h0M396 154h0" />
        </svg>
        <svg className={styles.roofs} viewBox="0 0 1600 300" preserveAspectRatio="xMidYMax slice">
          <path
            className={styles.far}
            d="M0 300V150h90v-26h70v26h60v-44h120v20h40v34h110v-60h26v-22h48v22h36v40h130v-24h90v54h70v-70h110v26h120v-40h80v-18h60v40h50v52h100v-34h140v-28h50V300Z"
          />
          <path
            className={styles.near}
            d="M0 300V206h60v-34h110v34h150v40h90v-66h44v-10h-8v-30q0-8 8-8h56q8 0 8 8v30h-8v10h70v54h180v-22h100v-46h120v46h60v36h140v-60h36v-12h-8v-26q0-8 8-8h50q8 0 8 8v26h-8v12h84v46h150v-30h100V300Z"
          />
          <g className={styles.lines}>
            <path d="M700 202v-54m-18 8h36m-30 12h24M1130 196v-70m-22 10h44m-36 14h28" />
            <path d="M180 206v-40m130 40v-40M180 170q65 22 130 0" />
          </g>
          {/* Washing on the line */}
          <path className={styles.washing} d="M198 176l24 5v26l-24-5ZM232 182h26v22h-26ZM268 181l24-5v24l-24 5Z" />
          <path
            className={styles.windows}
            d="M96 226h18v24H96ZM360 262h16v20h-16ZM440 206h16v22h-16ZM484 206h16v22h-16ZM640 252h18v22h-18ZM880 214h18v24h-18ZM930 214h18v24h-18ZM1196 216h16v22h-16ZM1250 216h16v22h-16ZM1420 246h18v24h-18ZM1520 220h18v24h-18Z"
          />
        </svg>
        <svg className={styles.kite} viewBox="0 0 120 150">
          <path d="M60 6 102 52 60 100 18 52Z" />
          <path className={styles.kitePanel} d="M60 6 102 52H18Z" />
          <path className={styles.kiteString} d="M60 6v94M18 52q42-26 84 0M60 100q-14 14 0 26t-6 22" />
        </svg>
      </div>
      <div className={styles.wall} />
      <div className={styles.standing}>{children}</div>
    </div>
  );
}
