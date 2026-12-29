import "server-only";
import { randomBytes } from "node:crypto";
import type { Types } from "mongoose";
import { connectToDatabase } from "@/server/db/connection";
import { SessionModel } from "@/server/db/models/session";

/** A session ends this long after signing in, however active it is. */
export const SESSION_SECONDS = 12 * 60 * 60;

/**
 * Records a sign-in and returns its id, which goes into the encrypted cookie. The
 * cookie is only a key to this record: without the record it is worthless.
 */
export async function startSession(user: { _id: Types.ObjectId; sessionVersion: number }): Promise<string> {
  const id = randomBytes(32).toString("base64url");
  await SessionModel.create({
    _id: id,
    userId: user._id,
    sessionVersion: user.sessionVersion,
    expiresAt: new Date(Date.now() + SESSION_SECONDS * 1000),
  });
  return id;
}

export async function findSession(id: string) {
  await connectToDatabase();
  // MongoDB removes expired records about once a minute, so check the time as well.
  return SessionModel.findOne({ _id: id, expiresAt: { $gt: new Date() } }).lean();
}

/** Ends one session. Every copy of its cookie stops working; other devices stay signed in. */
export async function endSession(id: string): Promise<void> {
  await connectToDatabase();
  await SessionModel.deleteOne({ _id: id });
}
