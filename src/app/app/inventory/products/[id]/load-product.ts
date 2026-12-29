import "server-only";
import { notFound } from "next/navigation";
import type { RequestContext } from "@/server/auth/context";
import { AppError } from "@/server/errors/app-error";
import { getProduct } from "@/server/modules/products/service";

/** Shows the not-found page for a missing product, and for another company's. */
export async function loadProduct(context: RequestContext, params: Promise<{ id: string }>) {
  try {
    return await getProduct(context, (await params).id);
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_FOUND") notFound();
    throw error;
  }
}
