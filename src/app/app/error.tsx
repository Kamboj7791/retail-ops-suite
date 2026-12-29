"use client";

import styles from "@/components/suite/page.module.scss";
import { Button } from "@/components/ui/button";

/** Replaces only the page: the navigation stays, so there is always a way on. */
export default function SuiteError({ error, retry }: { error: unknown; retry: () => void }) {
  // Next replaces server error messages with a digest that matches the server log.
  const digest = error instanceof Error && "digest" in error ? String(error.digest) : undefined;

  return (
    <div role="alert">
      <h1 className={styles.title}>This page could not be loaded</h1>
      <p className={styles.lede}>
        Nothing was changed. Try again, or open another page.
        {digest ? ` If it keeps happening, quote reference ${digest}.` : null}
      </p>
      <Button className={styles.section} onClick={() => retry()}>
        Try again
      </Button>
    </div>
  );
}
