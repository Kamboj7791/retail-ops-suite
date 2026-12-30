import type { Metadata } from "next";
import { Anek_Latin, Gotu } from "next/font/google";
import Link from "next/link";
import { EveningScene } from "./evening-scene";
import scene from "./evening-scene.module.scss";
import { Lamp } from "./lamp";
import styles from "./saanjh.module.scss";
import { Terrace, type Time } from "./terrace";

// Gotu has Latin and Devanagari letters drawn together, for the name in both scripts.
const display = Gotu({ weight: "400", subsets: ["latin", "devanagari"], variable: "--font-saanjh-display" });
const text = Anek_Latin({ subsets: ["latin"], variable: "--font-saanjh-text" });

export const metadata: Metadata = {
  title: { absolute: "Saanjh, a lamp that sets like the sun" },
  description: "Saanjh is a cordless table lamp with a glass disc. Lower the disc into its base and the light goes down with it.",
};

const EVENING: { time: Time; clock: string; title: string; text: string }[] = [
  { time: "day", clock: "5:10 pm", title: "Still light", text: "The disc rests low in its base, switched off." },
  { time: "dusk", clock: "6:35 pm", title: "The sun goes", text: "Lift the disc as the sky darkens. The higher it stands, the brighter it glows." },
  { time: "night", clock: "8:20 pm", title: "Yours stays up", text: "Fully raised, it lights a table for four." },
];

const PARTS = [
  { title: "A disc for a dimmer", text: "Opal glass, 12 cm across. It stops at any height, so there is no switch to look for and no app to open." },
  { title: "A base that stays put", text: "Two thirds of the weight sits below the rim. A breeze or an elbow won't tip it." },
  { title: "A handle for wandering", text: "One steel arch, wide enough for a whole hand. Take it from the table to the stairs to the roof." },
];

const FINISHES = [
  { id: "pital", name: "Pital", text: "Brass, left to darken where you hold it" },
  { id: "geru", name: "Geru", text: "Red ochre, like a painted doorstep" },
  { id: "kajal", name: "Kajal", text: "Kohl black, with a soft sheen" },
  { id: "raakh", name: "Raakh", text: "Ash grey, sanded matt" },
];

const SPECS = [
  ["Size", "21 cm tall, 17 cm wide"],
  ["Weight", "920 g"],
  ["Light", "Up to 250 lumens, warm white (2,400 K)"],
  ["Battery", "6 hours at full height, 40 at the lowest"],
  ["Charging", "USB-C, 3 hours"],
  ["Outdoors", "Safe in light rain (IP44)"],
  ["Repair", "Battery, light and disc come out with one screwdriver"],
];

export default function SaanjhPage() {
  return (
    <div className={`${styles.page} ${display.variable} ${text.variable}`}>
      <a href="#main" className={styles.skip}>Skip to content</a>
      <header className={styles.header}>
        <Link href="/saanjh" className={styles.name} aria-label="Saanjh, home">
          Saanjh <span lang="hi">साँझ</span>
        </Link>
        <nav aria-label="On this page">
          <a href="#evening">An evening</a>
          <a href="#lamp">The lamp</a>
          <a href="#finishes">Finishes</a>
        </nav>
      </header>
      <main id="main" tabIndex={-1}>
        <Terrace time="day" className={styles.hero}>
          <div className={styles.heroBody}>
            <div className={styles.heroText}>
              <h1>A lamp that sets like the sun</h1>
              <p>Saanjh is a cordless light for the table, the terrace and the power cut. Lower its glass disc into the base, and the light goes down with it.</p>
              <a href="#finishes" className={styles.button}>Choose a finish</a>
            </div>
            <Lamp className={styles.heroLamp} title="The Saanjh lamp: a round glass disc in a brass base, under an arched handle" />
          </div>
        </Terrace>

        <section id="evening" className={styles.evening} aria-labelledby="evening-title">
          <div className={styles.intro}>
            <h2 id="evening-title">As one goes down, the other comes up</h2>
            <p>साँझ (saanjh) is Hindi for the hour when the sun has almost gone and nobody has switched on a light yet.</p>
          </div>
          <EveningScene>
            <ol className={scene.times}>
              {EVENING.map(({ time, clock, title, text: description }) => (
                <li key={time}>
                  <Terrace time={time} className={scene.frame}>
                    <Lamp className={scene.frameLamp} />
                  </Terrace>
                  <div className={scene.caption}>
                    <h3><time>{clock}</time> {title}</h3>
                    <p>{description}</p>
                  </div>
                </li>
              ))}
            </ol>
            <Lamp className={scene.lamp} />
          </EveningScene>
        </section>

        <div className={styles.afterDark}>
          <section id="lamp" className={styles.parts} aria-labelledby="lamp-title">
            <Lamp className={styles.partsLamp} showTravel />
            <div>
              <h2 id="lamp-title">Three parts, one gesture</h2>
              <dl>
                {PARTS.map(({ title, text: description }) => (
                  <div key={title}>
                    <dt>{title}</dt>
                    <dd>{description}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </section>

          {/* The chosen radio button sets the colours through CSS, so this works without JavaScript. */}
          <section id="finishes" className={styles.finishes} aria-labelledby="finishes-title">
            <div className={styles.finishText}>
              <h2 id="finishes-title">Four finishes</h2>
              <fieldset>
                <legend className="sr-only">Finish of the lamp</legend>
                {FINISHES.map(({ id, name, text: description }, index) => (
                  <label key={id} className={styles[id]}>
                    <input type="radio" name="finish" value={id} defaultChecked={index === 0} />
                    <span className={styles.swatch} />
                    <span>
                      <strong lang="hi-Latn">{name}</strong>
                      {description}
                    </span>
                  </label>
                ))}
              </fieldset>
            </div>
            <Lamp className={styles.finishLamp} />
          </section>

          <section className={styles.specs} aria-labelledby="specs-title">
            <p className={styles.note}>Concept specifications – illustrative only</p>
            <h2 id="specs-title">The plain facts</h2>
            <dl>
              {SPECS.map(([term, value]) => (
                <div key={term}>
                  <dt>{term}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
      </main>

      <Terrace time="night" className={styles.closing}>
        <footer className={styles.footer}>
          <div>
            <p className={styles.closingLine}>Stay out a little longer.</p>
            <p>Saanjh is an invented brand, made to show design and motion work. The lamp does not exist and nothing is for sale.</p>
            <p><Link href="/" prefetch={false}>Back to the project</Link></p>
          </div>
          <Lamp className={styles.closingLamp} />
        </footer>
      </Terrace>
    </div>
  );
}
