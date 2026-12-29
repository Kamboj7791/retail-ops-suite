"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { sendJson } from "@/lib/api-client";
import { useSave } from "@/lib/use-save";
import { FormMessage } from "./field";

/** Archives or restores the record at this API path. Needs no confirmation: nothing is deleted, and the same button undoes it. */
export function StatusToggle({ path, archived }: { path: string; archived: boolean }) {
  const router = useRouter();
  const { pending, message, save } = useSave();
  return (
    <>
      <FormMessage>{message}</FormMessage>
      <Button
        variant="outline"
        disabled={pending}
        onClick={() =>
          save(async () => {
            await sendJson("PATCH", path, { status: archived ? "ACTIVE" : "ARCHIVED" });
            router.refresh();
          })
        }
      >
        {archived ? "Restore" : "Archive"}
      </Button>
    </>
  );
}
