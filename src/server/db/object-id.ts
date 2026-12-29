import "server-only";
import { Types } from "mongoose";
import { AppError } from "@/server/errors/app-error";

/** An id that cannot exist gets the same answer as one that does not exist. */
export function parseId(id: string, what: string): Types.ObjectId {
  if (!/^[0-9a-f]{24}$/i.test(id)) throw notFound(what);
  return new Types.ObjectId(id);
}

export function notFound(what: string): AppError {
  return new AppError("NOT_FOUND", `${what} not found.`);
}
