import Link from "next/link";
import styles from "@/components/suite/page.module.scss";

/** Keeps the navigation in place, unlike the site-wide page. */
export default function SuiteNotFound() {
  return (
    <>
      <h1 className={styles.title}>Page not found</h1>
      <p className={styles.lede}>It does not exist, or your role does not give access to it.</p>
      <p className={styles.section}>
        <Link href="/app" className={styles.back}>
          Back to Home
        </Link>
      </p>
    </>
  );
}
