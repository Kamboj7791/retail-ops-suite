import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import styles from "./home.module.scss";
import { Lamp } from "./saanjh/lamp";
import { Terrace } from "./saanjh/terrace";

/** [x, y, width, height, reserved] of the boxes on the two shelves. */
const BOXES: [number, number, number, number, boolean?][] = [
  [10, 44, 70, 53], [88, 22, 48, 75], [144, 58, 60, 39, true], [250, 30, 56, 67], [314, 50, 76, 47], [430, 14, 50, 83, true], [488, 40, 44, 57],
  [30, 146, 54, 51], [92, 126, 72, 71], [212, 152, 60, 45], [280, 118, 50, 79, true], [338, 140, 64, 57], [440, 132, 84, 65],
];

export default function HomePage() {
  return (
    <main className={styles.page}>
      <h1 className="sr-only">Godown and Saanjh</h1>
      <section className={styles.suite} aria-labelledby="suite">
        <h2 id="suite">Godown</h2>
        <p>Inventory and orders for companies that supply retail stores, with stock that stays right when two people act at once.</p>
        <div>
          <Link href="/login" className={buttonVariants({ size: "lg" })}>Open the operations suite</Link>
        </div>
        <p className={styles.source}>
          Demo accounts and documentation are in the <a href="https://github.com/Kamboj7791/retail-ops-suite">GitHub repository</a>.
        </p>
        <svg viewBox="0 0 540 204" aria-hidden="true">
          {BOXES.map(([x, y, width, height, reserved]) => (
            <rect key={`${x} ${y}`} x={x} y={y} width={width} height={height} rx="3" className={reserved ? styles.reserved : styles.box} />
          ))}
          <path d="M0 100h540M0 200h540" className={styles.shelf} />
        </svg>
      </section>
      <Terrace time="dusk" className={styles.brand}>
        <section aria-labelledby="brand">
          <h2 id="brand">Saanjh</h2>
          <p>An invented brand with one product: a cordless lamp that sets like the sun.</p>
          <Link href="/saanjh" className={styles.visit}>Visit Saanjh</Link>
        </section>
        <Lamp className={styles.lamp} />
      </Terrace>
    </main>
  );
}
