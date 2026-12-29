import Link from "next/link";
import { LuArrowDown, LuArrowUp } from "react-icons/lu";
import { buttonVariants } from "@/components/ui/button";
import { formatNumber } from "@/lib/format";
import { PAGE_SIZE } from "@/lib/inventory";
import table from "./table.module.scss";

/** The address of a list with these settings; empty ones are left out. */
export function listHref(path: string, settings: Record<string, string | number | undefined>): string {
  const used = Object.entries(settings).filter(([, value]) => value !== undefined && value !== "");
  return `${path}?${new URLSearchParams(used.map(([name, value]) => [name, String(value)]))}`;
}

type FilterSelectProps = {
  name: string;
  label: string;
  all: string;
  value?: string;
  options: [value: string, label: string][];
};

/** For use inside a FilterForm, where an empty value means "no filter". */
export function FilterSelect({ name, label, all, value, options }: FilterSelectProps) {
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

type Direction = "asc" | "desc";
type SortHeaderProps = {
  label: string;
  className?: string;
  /** The direction the list is sorted in, if it is sorted by this column. */
  current?: Direction;
  /** The direction of the first click. */
  first?: Direction;
  href: (dir: Direction) => string;
};

export function SortHeader({ label, className, current, first = "asc", href }: SortHeaderProps) {
  const next = current === undefined ? first : current === "asc" ? "desc" : "asc";
  const shown = current ?? first;
  return (
    <th scope="col" className={className} aria-sort={current && (current === "asc" ? "ascending" : "descending")}>
      <Link href={href(next)} className={table.sort} scroll={false}>
        {label}
        {shown === "desc" ? <LuArrowDown aria-hidden /> : <LuArrowUp aria-hidden />}
      </Link>
    </th>
  );
}

type PageLinksProps = { page: number; pageCount: number; total: number; shown: number; href: (page: number) => string };

export function PageLinks({ page, pageCount, total, shown, href }: PageLinksProps) {
  if (total === 0) return null;
  const first = (page - 1) * PAGE_SIZE + 1;
  return (
    <nav aria-label="Pages" className={table.pages}>
      <p>
        {formatNumber(first)} to {formatNumber(first + shown - 1)} of {formatNumber(total)}
      </p>
      {page > 1 ? (
        <Link href={href(page - 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>
          Previous
        </Link>
      ) : null}
      {page < pageCount ? (
        <Link href={href(page + 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>
          Next
        </Link>
      ) : null}
    </nav>
  );
}
