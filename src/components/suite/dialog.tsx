"use client";

import { type ComponentProps, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import styles from "./dialog.module.scss";

type DialogProps = {
  title: string;
  trigger: ComponentProps<typeof Button>;
  children: (close: () => void) => ReactNode;
};

/** A button that opens a modal. The native element handles focus, Escape and the backdrop. */
export function Dialog({ title, trigger, children }: DialogProps) {
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (open) dialog.current?.showModal();
    // Closing, rather than only removing the content, gives focus back to the button.
    else dialog.current?.close();
  }, [open]);

  return (
    <>
      <Button {...trigger} onClick={() => setOpen(true)} />
      {/* The content is only mounted while open, so every opening starts fresh. */}
      <dialog ref={dialog} className={styles.dialog} aria-labelledby={titleId} onClose={() => setOpen(false)}>
        {open ? (
          <>
            <h2 id={titleId} className={styles.title}>
              {title}
            </h2>
            {children(() => setOpen(false))}
          </>
        ) : null}
      </dialog>
    </>
  );
}
