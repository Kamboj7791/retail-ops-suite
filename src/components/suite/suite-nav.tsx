"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentType } from "react";
import { LuBoxes, LuClipboardList, LuHouse, LuMessagesSquare } from "react-icons/lu";
import { NavLink } from "./nav-link";
import styles from "./shell.module.scss";

type App = { name: string; icon: ComponentType; paths: string[]; links: [href: string, label: string, exact?: true][] };

type SuiteNavProps = { canManageTeam: boolean; canManageCustomers: boolean; canFulfil: boolean };

/** The app switcher, and the pages of the app that is open. */
export function SuiteNav({ canManageTeam, canManageCustomers, canFulfil }: SuiteNavProps) {
  const pathname = usePathname();
  const home: App = {
    name: "Home",
    icon: LuHouse,
    paths: ["/app"],
    links: [["/app", "Dashboard", true], ...(canManageTeam ? [["/app/team", "Team"] as [string, string]] : [])],
  };
  const others: App[] = [
    {
      name: "Inventory",
      icon: LuBoxes,
      paths: ["/app/inventory"],
      links: [
        ["/app/inventory", "Overview", true],
        ["/app/inventory/products", "Products"],
        ["/app/inventory/warehouses", "Warehouses"],
        ["/app/inventory/movements", "Stock history"],
      ],
    },
    {
      name: "Orders",
      icon: LuClipboardList,
      paths: ["/app/orders", "/app/fulfilment", "/app/customers"],
      links: [
        ["/app/orders", "Orders"],
        ...(canFulfil ? [["/app/fulfilment", "Fulfilment"] as [string, string]] : []),
        ...(canManageCustomers ? [["/app/customers", "Customers"] as [string, string]] : []),
      ],
    },
    {
      name: "Assistant",
      icon: LuMessagesSquare,
      paths: ["/app/assistant"],
      links: [["/app/assistant", "Ask a question"]],
    },
  ];
  const isIn = ({ paths }: App) => paths.some((path) => pathname === path || pathname.startsWith(`${path}/`));
  const open = others.find(isIn) ?? home;

  return (
    <div className={styles.navigation}>
      <nav aria-label="Apps" className={styles.apps}>
        {[home, ...others].map((app) => (
          <Link key={app.name} href={app.paths[0]!} aria-current={app === open ? "true" : undefined}>
            <app.icon />
            {app.name}
          </Link>
        ))}
      </nav>
      <nav aria-label={open.name} className={styles.nav}>
        {open.links.map(([href, label, exact]) => (
          <NavLink key={href} href={href} exact={exact}>
            {label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
