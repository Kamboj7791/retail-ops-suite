import Link from "next/link";
import table from "@/components/suite/table.module.scss";
import { formatChange, formatDateTime, formatNumber } from "@/lib/format";
import { movementLabel } from "@/lib/inventory";
import type { MovementSummary } from "@/server/modules/inventory/movements";

type Props = { movements: MovementSummary[]; empty: string; hideProduct?: boolean };

export function MovementsTable({ movements, empty, hideProduct = false }: Props) {
  if (movements.length === 0) return <p className={table.empty}>{empty}</p>;
  return (
    <table className={table.table}>
      <thead>
        <tr>
          <th scope="col">{hideProduct ? "Change" : "Product"}</th>
          <th scope="col" className={table.wide}>
            Warehouse
          </th>
          <th scope="col" className={table.number}>
            Available
          </th>
          <th scope="col" className={table.number}>
            Reserved
          </th>
          <th scope="col" className={table.wide}>
            By
          </th>
          <th scope="col" className={table.wide}>
            When
          </th>
        </tr>
      </thead>
      <tbody>
        {movements.map((movement) => {
          const { product, warehouse, user, approvedBy, reason, order } = movement;
          const type = movementLabel(movement.type);
          const when = formatDateTime(movement.createdAt);
          return (
            <tr key={movement.id}>
              <td>
                {hideProduct ? (
                  <span className={table.main}>{type}</span>
                ) : (
                  <Link href={`/app/inventory/products/${product.id}`} className={table.main}>
                    {product.name}
                  </Link>
                )}
                <span className={table.sub}>
                  {hideProduct ? null : `${type}. `}
                  {order ? (
                    <Link href={`/app/orders/${order.id}`} className={table.link}>
                      {order.number}
                    </Link>
                  ) : null}
                  {order ? ": " : null}
                  {reason}
                  {approvedBy ? `. Originally approved by ${approvedBy}.` : null}
                </span>
                <span className={table.narrow}>
                  {warehouse.code}, {user}, {when}
                </span>
              </td>
              <td className={table.wide}>
                <span className={table.code}>{warehouse.code}</span>
              </td>
              <Change before={movement.previousQuantity} change={movement.quantityChange} after={movement.newQuantity} />
              <Change before={movement.previousReserved} change={movement.reservedChange} after={movement.newReserved} />
              <td className={table.wide}>{user}</td>
              <td className={`${table.wide} ${table.quiet}`}>
                <time dateTime={movement.createdAt}>{when}</time>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Change({ before, change, after }: { before: number; change: number; after: number }) {
  if (change === 0) return <td className={`${table.number} ${table.quiet}`}>{formatNumber(after)}</td>;
  return (
    <td className={`${table.number} ${table.nowrap}`}>
      {formatChange(change)}
      <span className={table.sub}>
        {formatNumber(before)} → {formatNumber(after)}
      </span>
    </td>
  );
}
