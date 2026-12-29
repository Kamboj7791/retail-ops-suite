import { AppError } from "@/server/errors/app-error";

export const ROLES = ["ADMIN", "SALES", "WAREHOUSE"] as const;
export type Role = (typeof ROLES)[number];

/**
 * The only place that says who may do what. Each permission applies inside the
 * user's own company; company separation is enforced by the database layer.
 */
const PERMISSIONS = {
  "users:manage": ["ADMIN"],

  "products:read": ["ADMIN", "SALES", "WAREHOUSE"],
  "products:manage": ["ADMIN"],
  "warehouses:manage": ["ADMIN"],
  "stock:read": ["ADMIN", "SALES", "WAREHOUSE"],
  "stock:adjust": ["ADMIN", "WAREHOUSE"],

  "customers:manage": ["ADMIN", "SALES"],

  /** Every order in the company, whatever its status. */
  "orders:read-all": ["ADMIN", "SALES"],
  /** Orders that have been approved, and later stages. */
  "orders:read-approved": ["ADMIN", "SALES", "WAREHOUSE"],
  /** Create, edit, submit and withdraw orders the user created. */
  "orders:write-own": ["ADMIN", "SALES"],
  /** The same for orders created by others. */
  "orders:write-any": ["ADMIN"],
  /** Approve, reject, and cancel after approval. */
  "orders:approve": ["ADMIN"],
  /** Pack, dispatch and mark delivered. */
  "orders:fulfil": ["ADMIN", "WAREHOUSE"],

  /** What orders are worth: order totals, prices on orders and every sales figure. */
  "metrics:revenue": ["ADMIN", "SALES"],

  "assistant:use": ["ADMIN", "SALES", "WAREHOUSE"],
  /** How many questions the company asked, and what they cost in tokens. */
  "assistant:usage": ["ADMIN"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

export function can(role: Role, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}

export function authorize(user: { role: Role }, permission: Permission): void {
  if (!can(user.role, permission)) {
    throw new AppError("FORBIDDEN", "Your role does not allow this action.");
  }
}
