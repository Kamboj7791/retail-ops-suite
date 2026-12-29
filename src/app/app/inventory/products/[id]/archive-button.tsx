"use client";

import { useRouter } from "next/navigation";
import { FormMessage } from "@/components/suite/field";
import { Button } from "@/components/ui/button";
import { sendJson } from "@/lib/api-client";
import { useSave } from "@/lib/use-save";

/** Needs no confirmation: nothing is deleted, and the same button undoes it. */
export function ArchiveButton({ id, archived }: { id: string; archived: boolean }) {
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
            await sendJson("PATCH", `/api/v1/products/${id}`, { status: archived ? "ACTIVE" : "ARCHIVED" });
            router.refresh();
          })
        }
      >
        {archived ? "Restore" : "Archive"}
      </Button>
    </>
  );
}
