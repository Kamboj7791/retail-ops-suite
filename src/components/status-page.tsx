import type { ReactNode } from "react";
import styles from "./status-page.module.scss";

type StatusPageProps = { title: string; message: string; action?: ReactNode };

/** Full-screen message used for not-found, error and landing states. */
export function StatusPage({ title, message, action }: StatusPageProps) {
  return (
    <main className={styles.page}>
      <div className={styles.body}>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.message}>{message}</p>
        {action ? <div className={styles.action}>{action}</div> : null}
      </div>
    </main>
  );
}
