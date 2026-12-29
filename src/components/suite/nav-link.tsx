"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import styles from "./shell.module.scss";

export function NavLink({ href, exact = false, children }: { href: string; exact?: boolean; children: ReactNode }) {
  const pathname = usePathname();
  const active = pathname === href || (!exact && pathname.startsWith(`${href}/`));
  return (
    <Link href={href} className={styles.navLink} aria-current={active ? "page" : undefined}>
      {children}
      <Loading />
    </Link>
  );
}

/** Shows that a click was noticed while the page is still on its way. */
function Loading() {
  const { pending } = useLinkStatus();
  return <span aria-hidden className={styles.loading} data-pending={pending} />;
}
