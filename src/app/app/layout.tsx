import type { ReactNode } from "react";
import { NavLink } from "@/components/suite/nav-link";
import styles from "@/components/suite/shell.module.scss";
import { Button } from "@/components/ui/button";
import { signOut } from "@/server/auth/auth";
import { requirePageContext, revokeCurrentSession } from "@/server/auth/context";
import { can } from "@/server/auth/permissions";
import { getOwnCompany } from "@/server/modules/companies/service";
import { ROLE_LABELS } from "@/lib/roles";

async function signOutAction() {
  "use server";
  await revokeCurrentSession();
  await signOut({ redirectTo: "/login" });
}

/**
 * Frame around every suite page. Hiding a link here is only a convenience: pages do
 * their own checks, because layouts do not run again on every navigation.
 */
export default async function SuiteLayout({ children }: { children: ReactNode }) {
  const context = await requirePageContext();
  const company = await getOwnCompany(context);

  return (
    <div className={styles.shell}>
      <a href="#content" className={styles.skip}>
        Skip to content
      </a>
      <aside className={styles.sidebar}>
        <div className={styles.identity}>
          <p className={styles.brand}>Godown</p>
          <p className={styles.company}>{company.name}</p>
        </div>
        <nav aria-label="Suite" className={styles.nav}>
          <NavLink href="/app" exact>
            Home
          </NavLink>
          <div className={styles.group} role="group" aria-label="Inventory">
            <p aria-hidden>Inventory</p>
            <NavLink href="/app/inventory" exact>
              Overview
            </NavLink>
            <NavLink href="/app/inventory/products">Products</NavLink>
            <NavLink href="/app/inventory/warehouses">Warehouses</NavLink>
            <NavLink href="/app/inventory/movements">Stock history</NavLink>
          </div>
          {can(context.role, "users:manage") ? <NavLink href="/app/team">Team</NavLink> : null}
        </nav>
        <div className={styles.account}>
          <div>
            <p className={styles.person}>{context.name}</p>
            <p className={styles.role}>{ROLE_LABELS[context.role]}</p>
          </div>
          <form action={signOutAction}>
            <Button type="submit" variant="outline" size="sm">
              Sign out
            </Button>
          </form>
        </div>
      </aside>
      <main id="content" className={styles.content}>
        {children}
      </main>
    </div>
  );
}
