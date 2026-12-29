import type { ReactNode } from "react";
import styles from "./form.module.scss";

type ControlProps = { id: string; name: string; "aria-invalid"?: true; "aria-describedby"?: string };
type FieldProps = {
  name: string;
  label: string;
  hint?: string;
  error?: string;
  children: (control: ControlProps) => ReactNode;
};

/** Label, control, and the hint or error that belongs to it. */
export function Field({ name, label, hint, error, children }: FieldProps) {
  const note = error ?? hint;
  return (
    <div className={styles.field}>
      <label htmlFor={name}>{label}</label>
      {children({
        id: name,
        name,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": note ? `${name}-note` : undefined,
      })}
      {note ? (
        <p id={`${name}-note`} className={error ? styles.error : styles.hint}>
          {note}
        </p>
      ) : null}
    </div>
  );
}

/** Always present, so screen readers announce a message when it appears. */
export function FormMessage({ children }: { children?: string }) {
  return <div role="alert">{children ? <p className={styles.message}>{children}</p> : null}</div>;
}
