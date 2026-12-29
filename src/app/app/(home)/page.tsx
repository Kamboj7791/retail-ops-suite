import type { Metadata } from "next";
import Link from "next/link";
import styles from "@/components/suite/page.module.scss";
import { ROLE_LABELS } from "@/lib/roles";
import { requirePageContext } from "@/server/auth/context";
import { can, type Permission } from "@/server/auth/permissions";

export const metadata: Metadata = { title: "Home" };

/** Only what the suite can already do. */
const ACCESS: [label: string, permission: Permission][] = [
  ["View products and stock", "stock:read"],
  ["Adjust stock", "stock:adjust"],
  ["Manage products", "products:manage"],
  ["Manage customers", "customers:manage"],
  ["Create and submit orders", "orders:write-own"],
  ["Approve and reject orders", "orders:approve"],
  ["Pack and dispatch orders", "orders:fulfil"],
  ["Manage the team", "users:manage"],
];

export default async function SuiteHomePage() {
  const { name, role } = await requirePageContext();

  return (
    <>
      <h1 className={styles.title}>Welcome, {name}</h1>
      <p className={styles.lede}>Choose an app to start.</p>
      <ul className={styles.apps}>
        <li>
          <Link href="/app/inventory">Inventory</Link>
          <p>Products, warehouses, stock levels and stock history.</p>
        </li>
        <li>
          <Link href="/app/orders">Orders</Link>
          <p>
            {can(role, "customers:manage")
              ? "Customers and orders, from draft to delivered."
              : "Approved orders to pack, dispatch and mark delivered."}
          </p>
        </li>
      </ul>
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
