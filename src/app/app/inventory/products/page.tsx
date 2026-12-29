import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ProductBadge } from "@/components/suite/badge";
import { FilterForm } from "@/components/suite/filter-form";
import { FilterSelect, listHref, PageLinks, SortHeader } from "@/components/suite/list-controls";
import styles from "@/components/suite/page.module.scss";
import table from "@/components/suite/table.module.scss";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatNumber, formatPaise } from "@/lib/format";
import { requirePageContext } from "@/server/auth/context";
import { can } from "@/server/auth/permissions";
import { readPageQuery, type SearchParams } from "@/server/http/read-query";
import { type ListProductsQuery, listProductsSchema } from "@/server/modules/products/schema";
import { listCategories, listProducts } from "@/server/modules/products/service";
import { listWarehouses } from "@/server/modules/warehouses/service";

export const metadata: Metadata = { title: "Products" };

type Column = { label: string; sort?: ListProductsQuery["sort"]; className?: string };

const COLUMNS: Column[] = [
  { label: "Product", sort: "name" },
  { label: "SKU", sort: "sku", className: table.wide },
  { label: "Category", sort: "category", className: table.wide },
  { label: "Price", sort: "price", className: `${table.wide} ${table.number}` },
  { label: "Available", sort: "available", className: table.number },
  { label: "Reserved", className: `${table.wide} ${table.number}` },
  { label: "Reorder at", className: `${table.wide} ${table.number}` },
  { label: "Status" },
];

export default async function ProductsPage({ searchParams }: { searchParams: SearchParams }) {
  const context = await requirePageContext();
  const [asked, warehouses, categories] = await Promise.all([
    readPageQuery(searchParams, listProductsSchema),
    listWarehouses(context),
    listCategories(context),
  ]);
  // A warehouse this company does not have is dropped, like any other wrong filter.
  const query = { ...asked, warehouse: warehouses.find(({ id }) => id === asked.warehouse)?.id };
  const { products, total, page, pageCount } = await listProducts(context, query);
  if (page > pageCount) redirect(href(query, { page: pageCount }));

  const filtered = Boolean(query.q || query.category || query.warehouse || query.stock || query.status !== "ACTIVE");

  return (
    <>
      <div className={styles.header}>
        <h1 className={styles.title}>Products</h1>
        {can(context.role, "products:manage") ? (
          <Link href="/app/inventory/products/new" className={buttonVariants()}>
            Add product
          </Link>
        ) : null}
      </div>
      <FilterForm label="Find products" active={filtered}>
        <Input type="search" name="q" aria-label="Search by name or SKU" placeholder="Search by name or SKU" defaultValue={query.q} maxLength={80} />
        <FilterSelect name="category" label="Category" all="All categories" value={query.category} options={categories.map((name) => [name, name])} />
        <FilterSelect name="warehouse" label="Warehouse" all="All warehouses" value={query.warehouse} options={warehouses.map(({ id, name }) => [id, name])} />
        <FilterSelect name="stock" label="Stock level" all="Any stock level" value={query.stock} options={[["low", "Low stock"]]} />
        <FilterSelect name="status" label="Status" all="Active" value={query.status} options={[["ARCHIVED", "Archived"], ["ALL", "Active and archived"]]} />
        <input type="hidden" name="sort" value={query.sort} />
        <input type="hidden" name="dir" value={query.dir} />
      </FilterForm>

      {products.length === 0 ? (
        <p className={table.empty}>
          <strong>{filtered ? "No products match" : "No products yet"}</strong>
          {filtered ? "Try fewer words, or clear the filters." : "Products you add will be listed here."}
        </p>
      ) : (
        <table className={table.table}>
          <thead>
            <tr>
              {COLUMNS.map(({ label, sort, className }) =>
                sort ? (
                  <SortHeader
                    key={label}
                    label={label}
                    className={className}
                    current={query.sort === sort ? query.dir : undefined}
                    href={(dir) => href(query, { sort, dir, page: 1 })}
                  />
                ) : (
                  <th key={label} scope="col" className={className}>
                    {label}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {products.map((product) => (
              <tr key={product.id}>
                <td>
                  <Link href={`/app/inventory/products/${product.id}`} className={table.main}>
                    {product.name}
                  </Link>
                  <span className={table.narrow}>
                    <span className={table.code}>{product.sku}</span>
                  </span>
                </td>
                <td className={table.wide}>
                  <span className={table.code}>{product.sku}</span>
                </td>
                <td className={table.wide}>{product.category}</td>
                <td className={`${table.wide} ${table.number}`}>{formatPaise(product.pricePaise)}</td>
                <td className={table.number}>{formatNumber(product.available)}</td>
                <td className={`${table.wide} ${table.number}`}>{formatNumber(product.reserved)}</td>
                <td className={`${table.wide} ${table.number} ${table.quiet}`}>{formatNumber(product.reorderLevel)}</td>
                <td>
                  <ProductBadge {...product} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <PageLinks
        page={page}
        pageCount={pageCount}
        total={total}
        shown={products.length}
        href={(to) => href(query, { page: to })}
      />
    </>
  );
}

/** The address of this list with some of its settings changed. */
const href = (query: ListProductsQuery, changes: Partial<ListProductsQuery>) =>
  listHref("/app/inventory/products", { ...query, ...changes });
