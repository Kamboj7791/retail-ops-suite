import styles from "./figures.module.scss";

type Figure = { label: string; value: string; note?: string; alert?: boolean };

/** A row of headline numbers. */
export function Figures({ items }: { items: Figure[] }) {
  return (
    <dl className={styles.figures}>
      {items.map(({ label, value, note, alert }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd className={styles.value} data-alert={alert}>
            {value}
          </dd>
          {note ? <dd className={styles.note}>{note}</dd> : null}
        </div>
      ))}
    </dl>
  );
}
