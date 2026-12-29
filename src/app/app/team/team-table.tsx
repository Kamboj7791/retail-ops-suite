"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { sendJson } from "@/lib/api-client";
import { ROLE_LABELS, type RoleName } from "@/lib/roles";
import styles from "./team.module.scss";

type TeamMember = { id: string; name: string; email: string; role: RoleName; active: boolean };
type Changes = Partial<Pick<TeamMember, "role" | "active">>;

export function TeamTable({ users, currentUserId }: { users: TeamMember[]; currentUserId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<{ kind: "saved" | "failed"; text: string }>();

  function save(user: TeamMember, changes: Changes, done: string) {
    setStatus(undefined);
    startTransition(async () => {
      try {
        await sendJson("PATCH", `/api/v1/users/${user.id}`, changes);
        setStatus({ kind: "saved", text: done });
      } catch (error) {
        setStatus({ kind: "failed", text: error instanceof Error ? error.message : "The change was not saved." });
      }
      // Also after a failure: show what the server has, not what was attempted.
      startTransition(() => router.refresh());
    });
  }

  return (
    <div className={styles.wrapper}>
      <p role="status" className={styles.status} data-kind={status?.kind}>
        {status?.text}
      </p>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Person</th>
            <th scope="col">Role</th>
            <th scope="col">Access</th>
          </tr>
        </thead>
        <tbody>
          {users.map((user) => {
            const isSelf = user.id === currentUserId;
            return (
              <tr key={user.id}>
                <td>
                  <span className={styles.name}>
                    {user.name}
                    {isSelf ? " (you)" : ""}
                  </span>
                  <span className={styles.email}>{user.email}</span>
                </td>
                <td>
                  {isSelf ? (
                    ROLE_LABELS[user.role]
                  ) : (
                    <select
                      aria-label={`Role of ${user.name}`}
                      value={user.role}
                      disabled={pending}
                      onChange={(event) => {
                        const role = event.target.value as RoleName;
                        save(user, { role }, `${user.name} now has the ${ROLE_LABELS[role]} role.`);
                      }}
                    >
                      {Object.entries(ROLE_LABELS).map(([role, label]) => (
                        <option key={role} value={role}>
                          {label}
                        </option>
                      ))}
                    </select>
                  )}
                </td>
                <td>
                  <span className={styles.access}>
                    <span data-active={user.active}>{user.active ? "Active" : "Deactivated"}</span>
                    {isSelf ? null : (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={pending}
                        aria-label={`${user.active ? "Deactivate" : "Activate"} ${user.name}`}
                        onClick={() =>
                          save(
                            user,
                            { active: !user.active },
                            user.active ? `${user.name} no longer has access.` : `${user.name} can sign in again.`,
                          )
                        }
                      >
                        {user.active ? "Deactivate" : "Activate"}
                      </Button>
                    )}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
