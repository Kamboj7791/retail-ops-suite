import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/suite/badge";
import styles from "@/components/suite/page.module.scss";
import table from "@/components/suite/table.module.scss";
import { formatNumber } from "@/lib/format";
import { requirePageContext } from "@/server/auth/context";
import { can } from "@/server/auth/permissions";
import { listWarehouses } from "@/server/modules/warehouses/service";
import { WarehouseDialog } from "./warehouse-dialog";

export const metadata: Metadata = { title: "Warehouses" };

export default async function WarehousesPage() {
  const context = await requirePageContext();
  const warehouses = await listWarehouses(context);
  const canManage = can(context.role, "warehouses:manage");

  return (
    <>
      <div className={styles.header}>
        <h1 className={styles.title}>Warehouses</h1>
        {canManage ? <WarehouseDialog /> : null}
      </div>
      {warehouses.length === 0 ? (
        <p className={table.empty}>
          <strong>No warehouses yet</strong>
          Stock is always kept in a warehouse, so add one before recording deliveries.
        </p>
      ) : (
        <table className={table.table}>
          <thead>
            <tr>
              <th scope="col">Warehouse</th>
              <th scope="col" className={table.wide}>
                Address
              </th>
              <th scope="col" className={`${table.wide} ${table.number}`}>
                Products in stock
              </th>
              <th scope="col" className={table.number}>
                Available
              </th>
              <th scope="col" className={`${table.wide} ${table.number}`}>
                Reserved
              </th>
              <th scope="col">Status</th>
              {canManage ? (
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {warehouses.map((warehouse) => (
              <tr key={warehouse.id}>
                <td>
                  <Link href={`/app/inventory/products?warehouse=${warehouse.id}`} className={table.main}>
                    {warehouse.name}
                  </Link>
                  <span className={`${table.sub} ${table.code}`}>{warehouse.code}</span>
                </td>
                <td className={table.wide}>
                  {warehouse.city}
                  <span className={table.sub}>{warehouse.address}</span>
                </td>
                <td className={`${table.wide} ${table.number}`}>{formatNumber(warehouse.products)}</td>
                <td className={table.number}>{formatNumber(warehouse.available)}</td>
                <td className={`${table.wide} ${table.number}`}>{formatNumber(warehouse.reserved)}</td>
                <td>
                  <Badge tone={warehouse.active ? "positive" : "neutral"}>{warehouse.active ? "Active" : "Inactive"}</Badge>
                </td>
                {canManage ? (
                  <td className={table.number}>
                    <WarehouseDialog warehouse={warehouse} />
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
