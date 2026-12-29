"use client";

import ErrorPage from "./error";
import "@/styles/globals.css";

/** Replaces the root layout when the layout itself fails. */
export default function GlobalError(props: { error: unknown; retry: () => void }) {
  return (
    <html lang="en-IN">
      <body>
        <ErrorPage {...props} />
      </body>
    </html>
  );
}
