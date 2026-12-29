"use client";

import { useRef } from "react";

/**
 * Gives each intended change its own key. Sending the same change again, for example after
 * a lost connection, repeats the key, and the server then answers with the first result
 * instead of applying it twice.
 */
export function useRequestKey() {
  const last = useRef({ change: "", key: "" });
  return (change: unknown): string => {
    const text = JSON.stringify(change);
    if (last.current.change !== text) last.current = { change: text, key: crypto.randomUUID() };
    return last.current.key;
  };
}
