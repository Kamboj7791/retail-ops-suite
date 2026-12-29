import "server-only";
import { notFound } from "next/navigation";
import { AppError } from "@/server/errors/app-error";

/** For pages: shows the not-found page for a missing record, and for another company's. */
export async function orNotFound<T>(record: Promise<T>): Promise<T> {
  try {
    return await record;
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_FOUND") notFound();
    throw error;
  }
}
