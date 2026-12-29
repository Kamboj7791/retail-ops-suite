"use client";

import { StatusPage } from "@/components/status-page";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  // Next replaces server error messages with a digest that matches the server log.
  const digest = error instanceof Error && "digest" in error ? String(error.digest) : undefined;

  return (
    <StatusPage
      title="This page could not be loaded"
      message={digest ? `Try again. If it keeps happening, quote reference ${digest}.` : "Try again in a moment."}
      action={<Button onClick={() => retry()}>Try again</Button>}
    />
  );
}
