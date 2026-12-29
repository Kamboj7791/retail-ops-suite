import Link from "next/link";
import table from "@/components/suite/table.module.scss";
import { formatChange, formatDateTime, formatNumber } from "@/lib/format";
import { ADJUSTMENTS } from "@/lib/inventory";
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
            Units
          </th>
          <th scope="col" className={`${table.wide} ${table.number}`}>
            Before and after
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
          const { product, warehouse, user, reason } = movement;
          const type = ADJUSTMENTS[movement.type].label;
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
                <span className={table.sub}>{hideProduct ? reason : `${type}. ${reason}`}</span>
                <span className={table.narrow}>
                  {warehouse.code}, {user}, {when}
                </span>
              </td>
              <td className={table.wide}>
                <span className={table.code}>{warehouse.code}</span>
              </td>
              <td className={table.number}>{formatChange(movement.quantityChange)}</td>
              <td className={`${table.wide} ${table.number} ${table.quiet}`}>
                {formatNumber(movement.previousQuantity)} → {formatNumber(movement.newQuantity)}
              </td>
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
