import styles from "./page-skeleton.module.scss";

/** Stands in for a page while its data is read. */
export function PageSkeleton() {
  return (
    <div role="status" className={styles.skeleton}>
      <span className="sr-only">Loading</span>
      <div className={styles.title} />
      <div className={styles.band} />
      {Array.from({ length: 8 }, (_, index) => (
        <div key={index} className={styles.row} />
      ))}
    </div>
  );
}
