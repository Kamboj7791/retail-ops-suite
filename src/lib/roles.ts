export const ROLE_LABELS = { ADMIN: "Admin", SALES: "Sales", WAREHOUSE: "Warehouse" } as const;
export type RoleName = keyof typeof ROLE_LABELS;
