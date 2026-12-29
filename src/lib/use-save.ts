"use client";

import { useState, useTransition } from "react";
import { ApiError } from "./api-client";

/** State of a form that saves through the API: busy, and what went wrong last time. */
export function useSave() {
  const [pending, startTransition] = useTransition();
  const [failure, setFailure] = useState<ApiError>();

  function save(work: () => Promise<void>) {
    startTransition(async () => {
      try {
        await work();
        setFailure(undefined);
      } catch (error) {
        setFailure(error instanceof ApiError ? error : new ApiError("Something went wrong. Please try again."));
      }
    });
  }

  return { pending, message: failure?.message, fields: failure?.fields ?? {}, save };
}
