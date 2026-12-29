import { describe, expect, it } from "vitest";
import { ALL_PERMISSIONS, authorize, can, type Permission, type Role } from "@/server/auth/permissions";

/** Written out by hand on purpose: a change to the rules must be made twice. */
const ALLOWED: Record<Role, Permission[]> = {
  ADMIN: ALL_PERMISSIONS,
  SALES: [
    "products:read",
    "stock:read",
    "customers:manage",
    "orders:read-all",
    "orders:read-approved",
    "orders:write-own",
    "metrics:revenue",
    "assistant:use",
  ],
  WAREHOUSE: ["products:read", "stock:read", "stock:adjust", "orders:read-approved", "orders:fulfil", "assistant:use"],
};

describe("permissions", () => {
  it.each(Object.entries(ALLOWED) as [Role, Permission[]][])("gives %s exactly its permissions", (role, allowed) => {
    expect(ALL_PERMISSIONS.filter((permission) => can(role, permission))).toEqual(allowed);
  });

  it("refuses with FORBIDDEN", () => {
    expect(() => authorize({ role: "SALES" }, "orders:approve")).toThrow(expect.objectContaining({ status: 403 }));
    expect(() => authorize({ role: "ADMIN" }, "orders:approve")).not.toThrow();
  });
});
