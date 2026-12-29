import type { Metadata } from "next";
import { notFound } from "next/navigation";
import styles from "@/components/suite/page.module.scss";
import { requirePageContext } from "@/server/auth/context";
import { can } from "@/server/auth/permissions";
import { listUsers } from "@/server/modules/users/service";
import { TeamTable } from "./team-table";

export const metadata: Metadata = { title: "Team" };

export default async function TeamPage() {
  const context = await requirePageContext();
  if (!can(context.role, "users:manage")) notFound();
  const users = await listUsers(context);

  return (
    <>
      <h1 className={styles.title}>Team</h1>
      <p className={styles.lede}>
        Changes apply the next time the person opens or does anything. Deactivating someone also signs them out
        everywhere.
      </p>
      <TeamTable users={users} currentUserId={context.userId.toString()} />
    </>
  );
}
