import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LuArrowDown, LuArrowUp } from "react-icons/lu";
import { ProductBadge } from "@/components/suite/badge";
import { FilterForm } from "@/components/suite/filter-form";
import styles from "@/components/suite/page.module.scss";
import table from "@/components/suite/table.module.scss";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatNumber, formatPaise } from "@/lib/format";
import { PAGE_SIZE } from "@/lib/inventory";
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
  const first = (page - 1) * PAGE_SIZE + 1;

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
        <Select name="category" label="Category" all="All categories" value={query.category} options={categories.map((name) => [name, name])} />
        <Select name="warehouse" label="Warehouse" all="All warehouses" value={query.warehouse} options={warehouses.map(({ id, name }) => [id, name])} />
        <Select name="stock" label="Stock level" all="Any stock level" value={query.stock} options={[["low", "Low stock"]]} />
        <Select name="status" label="Status" all="Active" value={query.status} options={[["ARCHIVED", "Archived"], ["ALL", "Active and archived"]]} />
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
              {COLUMNS.map((column) => (
                <HeaderCell key={column.label} column={column} query={query} />
              ))}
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

      {total > 0 ? (
        <nav aria-label="Pages" className={table.pages}>
          <p>
            {formatNumber(first)} to {formatNumber(first + products.length - 1)} of {formatNumber(total)}
          </p>
          {page > 1 ? (
            <Link href={href(query, { page: page - 1 })} className={buttonVariants({ variant: "outline", size: "sm" })}>
              Previous
            </Link>
          ) : null}
          {page < pageCount ? (
            <Link href={href(query, { page: page + 1 })} className={buttonVariants({ variant: "outline", size: "sm" })}>
              Next
            </Link>
          ) : null}
        </nav>
      ) : null}
    </>
  );
}

function HeaderCell({ column: { label, sort, className }, query }: { column: Column; query: ListProductsQuery }) {
  if (!sort) {
    return (
      <th scope="col" className={className}>
        {label}
      </th>
    );
  }
  const current = query.sort === sort;
  const descending = current && query.dir === "desc";
  const dir = current && !descending ? "desc" : "asc";
  return (
    <th scope="col" className={className} aria-sort={current ? (descending ? "descending" : "ascending") : undefined}>
      <Link href={href(query, { sort, dir, page: 1 })} className={table.sort} scroll={false}>
        {label}
        {descending ? <LuArrowDown aria-hidden /> : <LuArrowUp aria-hidden />}
      </Link>
    </th>
  );
}

type SelectProps = { name: string; label: string; all: string; value?: string; options: [value: string, label: string][] };

function Select({ name, label, all, value, options }: SelectProps) {
  const known = options.some(([option]) => option === value);
  return (
    <select name={name} aria-label={label} defaultValue={known ? value : ""}>
      <option value="">{all}</option>
      {options.map(([option, text]) => (
        <option key={option} value={option}>
          {text}
        </option>
      ))}
    </select>
  );
}

/** The address of this list with some of its settings changed. */
function href(query: ListProductsQuery, changes: Partial<ListProductsQuery>): string {
  const settings = Object.entries({ ...query, ...changes }).filter(([, value]) => value !== undefined && value !== "");
  return `/app/inventory/products?${new URLSearchParams(settings.map(([name, value]) => [name, String(value)]))}`;
}
