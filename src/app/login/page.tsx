import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { CSSProperties } from "react";
import { getContext } from "@/server/auth/context";
import { LoginForm } from "./login-form";
import styles from "./login.module.scss";

export const metadata: Metadata = { title: "Sign in" };

/** [width, height %, reserved] of each box on each shelf. */
const SHELVES: [number, number, boolean?][][] = [
  [[3, 42], [2, 64], [4, 36]],
  [[2, 70], [2, 58, true], [3, 44], [2, 66]],
  [[4, 48], [3, 72]],
  [[2, 38], [3, 60], [2, 74], [3, 50, true]],
  [[3, 68], [4, 46], [2, 62]],
];

export default async function LoginPage() {
  if (await getContext()) redirect("/app");

  return (
    <main className={styles.page}>
      <section className={styles.panel}>
        <div className={styles.content}>
          <p className={styles.brand}>Godown</p>
          <h1 className={styles.title}>Sign in</h1>
          <p className={styles.lede}>One account for inventory and orders.</p>
          <LoginForm />
        </div>
      </section>
      <div className={styles.rack} aria-hidden="true">
        {SHELVES.map((boxes, shelf) => (
          <div key={shelf} className={styles.shelf}>
            {boxes.map(([width, height, reserved], box) => (
              <span
                key={box}
                data-reserved={reserved || undefined}
                style={{ "--w": width, "--h": `${height}%` } as CSSProperties}
              />
            ))}
          </div>
        ))}
      </div>
    </main>
  );
}
