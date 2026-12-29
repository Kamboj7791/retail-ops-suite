import { mongo } from "mongoose";
import { ZodError } from "zod";
import { AppError } from "./app-error";

const DUPLICATE_KEY = 11000;

/**
 * Turns anything thrown into an AppError. Unknown errors become a generic
 * INTERNAL error so that driver messages and stack traces never reach a client.
 */
export function normalizeError(error: unknown): AppError {
  if (error instanceof AppError) return error;

  if (error instanceof ZodError) {
    const fields = error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message }));
    return new AppError("VALIDATION_FAILED", "Some fields are invalid.", { fields });
  }

  if (error instanceof mongo.MongoServerError && error.code === DUPLICATE_KEY) {
    return new AppError("CONFLICT", "A record with these details already exists.");
  }

  if (isDatabaseUnavailable(error)) {
    return new AppError("SERVICE_UNAVAILABLE", "The database is unavailable. Please try again shortly.");
  }

  return new AppError("INTERNAL", "Something went wrong on our side.");
}

function isDatabaseUnavailable(error: unknown): boolean {
  if (error instanceof mongo.MongoNetworkError || error instanceof mongo.MongoServerSelectionError) return true;
  if (error instanceof mongo.MongoError && error.hasErrorLabel("TransientTransactionError")) return true;
  // Mongoose wraps the driver's server selection error in its own class.
  return error instanceof Error && error.name === "MongooseServerSelectionError";
}
