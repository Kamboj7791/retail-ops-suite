"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type ReactNode, useEffect, useRef, useTransition } from "react";
import { Button } from "@/components/ui/button";
import styles from "./filters.module.scss";

const TYPING_PAUSE_MS = 250;

/**
 * Keeps filters in the address, so a filtered list can be bookmarked, shared and reached
 * with the back button. The inputs are the children; an empty value means "no filter".
 */
export function FilterForm({ label, active, children }: { label: string; active: boolean; children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const form = useRef<HTMLFormElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [pending, startTransition] = useTransition();

  // After back or forward the inputs must match the address again.
  useEffect(() => {
    if (timer.current) return;
    for (const input of visibleInputs(form.current)) {
      if (input !== document.activeElement) input.value = searchParams.get(input.name) ?? "";
    }
  }, [searchParams]);
  useEffect(() => () => clearTimeout(timer.current), []);

  function apply() {
    clearTimeout(timer.current);
    timer.current = undefined;
    const filled = [...new FormData(form.current!)].filter(([, value]) => value !== "") as [string, string][];
    startTransition(() => router.replace(`${pathname}?${new URLSearchParams(filled)}`, { scroll: false }));
  }

  return (
    <form
      ref={form}
      role="search"
      aria-label={label}
      aria-busy={pending}
      className={styles.filters}
      onSubmit={(event) => {
        event.preventDefault();
        apply();
      }}
      onChange={(event) => {
        clearTimeout(timer.current);
        const typing = (event.target as HTMLElement).matches("input[type=search]");
        if (typing) timer.current = setTimeout(apply, TYPING_PAUSE_MS);
        else apply();
      }}
    >
      {children}
      {active ? (
        <Button
          variant="ghost"
          onClick={() => {
            for (const input of visibleInputs(form.current)) input.value = "";
            apply();
          }}
        >
          Clear
        </Button>
      ) : null}
      <span className={styles.pending} role="status">
        {pending ? "Updating…" : ""}
      </span>
    </form>
  );
}

const visibleInputs = (form: HTMLFormElement | null) => [
  ...(form?.querySelectorAll<HTMLInputElement | HTMLSelectElement>("select, input[type=search]") ?? []),
];
