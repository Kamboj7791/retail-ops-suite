import "server-only";
import { AiUsageModel } from "./ai-usage";
import { CompanyModel } from "./company";
import { CustomerModel } from "./customer";
import { IdempotencyKeyModel } from "./idempotency-key";
import { InventoryModel } from "./inventory";
import { LoginAttemptModel } from "./login-attempt";
import { OrderModel } from "./order";
import { ProductModel } from "./product";
import { SessionModel } from "./session";
import { StockMovementModel } from "./stock-movement";
import { UserModel } from "./user";
import { WarehouseModel } from "./warehouse";

/** Every model, for the script that creates indexes. */
export const ALL_MODELS = [
  CompanyModel,
  UserModel,
  SessionModel,
  LoginAttemptModel,
  ProductModel,
  WarehouseModel,
  InventoryModel,
  StockMovementModel,
  IdempotencyKeyModel,
  CustomerModel,
  OrderModel,
  AiUsageModel,
];
