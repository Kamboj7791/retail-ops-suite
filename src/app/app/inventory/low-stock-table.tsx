import Link from "next/link";
import { ProductBadge } from "@/components/suite/badge";
import table from "@/components/suite/table.module.scss";
import { formatNumber } from "@/lib/format";
import type { ProductSummary } from "@/server/modules/products/service";

export function LowStockTable({ products }: { products: ProductSummary[] }) {
  if (products.length === 0) return <p className={table.empty}>Every active product is above its reorder level.</p>;
  return (
    <table className={table.table}>
      <thead>
        <tr>
          <th scope="col">Product</th>
          <th scope="col" className={table.number}>
            Available
          </th>
          <th scope="col" className={table.number}>
            Reorder at
          </th>
          <th scope="col" className={table.wide}>
            Status
          </th>
        </tr>
      </thead>
      <tbody>
        {products.map((product) => (
          <tr key={product.id}>
            <td>
              <Link href={`/app/inventory/products/${product.id}`} className={table.main}>
                {product.name}
              </Link>
            </td>
            <td className={table.number}>{formatNumber(product.available)}</td>
            <td className={table.number}>{formatNumber(product.reorderLevel)}</td>
            <td className={table.wide}>
              <ProductBadge {...product} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
