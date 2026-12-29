import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Badge } from "@/components/suite/badge";
import { FilterForm } from "@/components/suite/filter-form";
import { FilterSelect, listHref, PageLinks, SortHeader } from "@/components/suite/list-controls";
import styles from "@/components/suite/page.module.scss";
import table from "@/components/suite/table.module.scss";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requirePageContext } from "@/server/auth/context";
import { can } from "@/server/auth/permissions";
import { readPageQuery, type SearchParams } from "@/server/http/read-query";
import { type ListCustomersQuery, listCustomersSchema } from "@/server/modules/customers/schema";
import { listCustomers } from "@/server/modules/customers/service";

export const metadata: Metadata = { title: "Customers" };

const COLUMNS: { label: string; sort?: ListCustomersQuery["sort"]; className?: string }[] = [
  { label: "Customer", sort: "name" },
  { label: "Code", sort: "code", className: table.wide },
  { label: "City", sort: "city", className: table.wide },
  { label: "Email", className: table.wide },
  { label: "Phone", className: table.wide },
  { label: "Status" },
];

export default async function CustomersPage({ searchParams }: { searchParams: SearchParams }) {
  const context = await requirePageContext();
  if (!can(context.role, "customers:manage")) notFound();
  const query = await readPageQuery(searchParams, listCustomersSchema);
  const { customers, total, page, pageCount } = await listCustomers(context, query);
  if (page > pageCount) redirect(href(query, { page: pageCount }));
  const filtered = Boolean(query.q || query.status !== "ACTIVE");

  return (
    <>
      <div className={styles.header}>
        <h1 className={styles.title}>Customers</h1>
        <Link href="/app/customers/new" className={buttonVariants()}>
          Add customer
        </Link>
      </div>
      <FilterForm label="Find customers" active={filtered}>
        <Input
          type="search"
          name="q"
          aria-label="Search by name, code, city, email or phone"
          placeholder="Name, code, city, email or phone"
          defaultValue={query.q}
          maxLength={80}
        />
        <FilterSelect
          name="status"
          label="Status"
          all="Active"
          value={query.status}
          options={[["ARCHIVED", "Archived"], ["ALL", "Active and archived"]]}
        />
        <input type="hidden" name="sort" value={query.sort} />
        <input type="hidden" name="dir" value={query.dir} />
      </FilterForm>

      {customers.length === 0 ? (
        <p className={table.empty}>
          <strong>{filtered ? "No customers match" : "No customers yet"}</strong>
          {filtered ? "Try fewer words, or clear the filters." : "Add the retail stores you supply."}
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
            {customers.map((customer) => (
              <tr key={customer.id}>
                <td>
                  <Link href={`/app/customers/${customer.id}`} className={table.main}>
                    {customer.name}
                  </Link>
                  <span className={table.narrow}>
                    <span className={table.code}>{customer.code}</span> {customer.city}
                  </span>
                </td>
                <td className={table.wide}>
                  <span className={table.code}>{customer.code}</span>
                </td>
                <td className={table.wide}>{customer.city}</td>
                <td className={`${table.wide} ${table.quiet}`}>{customer.email}</td>
                <td className={`${table.wide} ${table.quiet}`}>{customer.phone}</td>
                <td>
                  <Badge tone={customer.status === "ACTIVE" ? "positive" : "neutral"}>
                    {customer.status === "ACTIVE" ? "Active" : "Archived"}
                  </Badge>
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
        shown={customers.length}
        href={(to) => href(query, { page: to })}
      />
    </>
  );
}

const href = (query: ListCustomersQuery, changes: Partial<ListCustomersQuery>) =>
  listHref("/app/customers", { ...query, ...changes });
