import "server-only";
import { mongo } from "mongoose";
import { AppError } from "@/server/errors/app-error";

/** Explains which unique value was taken. Use as `.catch(onDuplicate("..."))`. */
export const onDuplicate =
  (message: string) =>
  (error: unknown): never => {
    if (error instanceof mongo.MongoServerError && error.code === 11000) throw new AppError("CONFLICT", message);
    throw error;
  };
