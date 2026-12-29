import "server-only";
import { CompanyModel } from "./company";
import { LoginAttemptModel } from "./login-attempt";
import { UserModel } from "./user";

/** Every model, for the script that creates indexes. */
export const ALL_MODELS = [CompanyModel, UserModel, LoginAttemptModel];
