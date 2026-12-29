import type { Metadata } from "next";
import styles from "@/components/suite/page.module.scss";
import { ROLE_LABELS } from "@/lib/roles";
import { requirePageContext } from "@/server/auth/context";
import { can, type Permission } from "@/server/auth/permissions";

export const metadata: Metadata = { title: "Home" };

const ACCESS: [label: string, permission: Permission][] = [
  ["View products and stock", "stock:read"],
  ["Adjust stock", "stock:adjust"],
  ["Manage products", "products:manage"],
  ["Manage customers", "customers:manage"],
  ["Create and submit orders", "orders:write-own"],
  ["Approve and reject orders", "orders:approve"],
  ["Pack and dispatch orders", "orders:fulfil"],
  ["View revenue", "metrics:revenue"],
  ["Manage the team", "users:manage"],
];

export default async function SuiteHomePage() {
  const { name, role } = await requirePageContext();

  return (
    <>
      <h1 className={styles.title}>Welcome, {name}</h1>
      <p className={styles.lede}>Inventory is ready to use. Orders are still being built and will appear here when they are ready.</p>
      <section className={styles.access}>
        <h2>What the {ROLE_LABELS[role]} role can do</h2>
        <ul>
          {ACCESS.map(([label, permission]) => (
            <li key={permission}>
              <span>{label}</span>
              {can(role, permission) ? (
                <span className={styles.yes}>Allowed</span>
              ) : (
                <span className={styles.no}>Not allowed</span>
              )}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
