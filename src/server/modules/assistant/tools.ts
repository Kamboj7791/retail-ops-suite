import "server-only";
import { z } from "zod";
import { formatDateTime, formatPaise } from "@/lib/format";
import { ORDER_STATUSES, SALES_PERIODS } from "@/lib/orders";
import type { RequestContext } from "@/server/auth/context";
import { authorize, can, type Permission } from "@/server/auth/permissions";
import { AppError } from "@/server/errors/app-error";
import { listCustomersSchema } from "../customers/schema";
import { listCustomers } from "../customers/service";
import { getRunOut, RUN_OUT_DAYS } from "../inventory/run-out";
import { getOrder, listOrders, type OrderSummary } from "../orders/queries";
import { getOrderTotals, getSales } from "../orders/reports";
import { listOrdersSchema } from "../orders/schema";
import { listProductsSchema } from "../products/schema";
import { findLowStock, listProducts } from "../products/service";
import { listWarehouses } from "../warehouses/service";
import type { ToolDefinition } from "./openrouter";

/** Rows per answer. The model also gets the total, so it can say how many there are. */
const MAX_ROWS = 10;

type Tool = {
  description: string;
  /** Shown to the user while it runs. */
  label: string;
  permission: Permission;
  input: z.ZodType;
  run: (context: RequestContext, input: unknown) => Promise<object>;
};

/** Checks the model's arguments before anything runs, like a request from the internet. */
function tool<Input extends z.ZodType>(
  definition: Omit<Tool, "input" | "run"> & {
    input: Input;
    run: (context: RequestContext, input: z.infer<Input>) => Promise<object>;
  },
): Tool {
  return { ...definition, run: async (context, input) => definition.run(context, definition.input.parse(input)) };
}

const none = z.strictObject({});
const search = z.string().trim().max(80);
const rupees = z.int().min(0).max(1_000_000_000);

/**
 * Everything the assistant can do. Each tool only reads, through the service that the pages
 * use, as the signed-in user. The model picks a tool and its arguments; it never sees or
 * chooses a company, a user, a collection or a query. Amounts are given as finished text,
 * so that the model has nothing to convert. Contact details are left out: they would go to
 * the AI provider, and no question needs them.
 */
const TOOLS: Record<string, Tool> = {
  low_stock_products: tool({
    description: "Active products at or below their reorder level, most urgent first.",
    label: "Low-stock products",
    permission: "stock:read",
    input: none,
    run: async (context) => {
      const { products, total } = await findLowStock(context, MAX_ROWS);
      return { total, products: products.map(({ sku, name, available, reorderLevel }) => ({ sku, name, available, reorderLevel })) };
    },
  }),
  products_running_out: tool({
    description: `Products that will run out first: available stock divided by average daily dispatches of the last ${RUN_OUT_DAYS} days.`,
    label: "Products that run out first",
    permission: "stock:read",
    input: none,
    run: async (context) => ({
      products: (await getRunOut(context, MAX_ROWS)).map(({ sku, name, available, perDay, daysLeft }) => ({
        sku, name, available, dispatchedPerDay: Number(perDay.toFixed(1)), daysLeft: Number(daysLeft.toFixed(1)),
      })),
    }),
  }),
  search_products: tool({
    description: "Finds active products by name or SKU, with price before GST and stock in all warehouses together.",
    label: "Products",
    permission: "products:read",
    input: z.strictObject({ search: search.describe("Words from the name or SKU") }),
    run: async (context, { search: q }) => {
      const { products, total } = await listProducts(context, listProductsSchema.parse({ q }));
      return {
        total,
        products: products.slice(0, MAX_ROWS).map(({ sku, name, category, pricePaise, available, reserved, reorderLevel }) => ({
          sku, name, category, price: formatPaise(pricePaise), available, reserved, reorderLevel,
        })),
      };
    },
  }),
  warehouse_stock: tool({
    description: "All warehouses with their available and reserved units.",
    label: "Stock by warehouse",
    permission: "stock:read",
    input: none,
    run: async (context) => ({
      warehouses: (await listWarehouses(context)).map(({ code, name, city, active, products, available, reserved }) => ({
        code, name, city, active, products, available, reserved,
      })),
    }),
  }),
  order_totals: tool({
    description:
      "Number of orders in every status and, if the role allows it, their value. salesValue is the current order value: approved, packed, dispatched and delivered orders with GST. pendingValue is draft and submitted orders.",
    label: "Order totals",
    permission: "orders:read-approved",
    input: none,
    run: async (context) => {
      const { byStatus, value } = await getOrderTotals(context);
      return {
        byStatus: byStatus.map(({ status, count, valuePaise }) => ({ status, count, value: money(valuePaise) })),
        salesValue: money(value?.salesPaise),
        pendingValue: money(value?.pendingPaise),
      };
    },
  }),
  search_orders: tool({
    description:
      "Lists orders. SUBMITTED orders await approval. APPROVED orders wait to be packed and PACKED orders wait to be dispatched; both await fulfilment.",
    label: "Orders",
    permission: "orders:read-approved",
    input: z.strictObject({
      search: search.optional().describe("Order number or customer name"),
      status: z.enum(ORDER_STATUSES).optional(),
      minRupees: rupees.optional().describe("Smallest order total"),
      maxRupees: rupees.optional().describe("Largest order total"),
      sort: z.enum(["newest", "oldest", "highest_value"]).optional(),
    }),
    run: async (context, { search: q, status, minRupees: min, maxRupees: max, sort = "newest" }) => {
      const order = sort === "highest_value" ? { sort: "total" } : { dir: sort === "oldest" ? "asc" : "desc" };
      const { orders, total } = await listOrders(context, listOrdersSchema.parse({ q, status, min, max, ...order }));
      return { total, orders: orders.slice(0, MAX_ROWS).map(orderRow) };
    },
  }),
  order_details: tool({
    description: "One order with its products and history.",
    label: "One order",
    permission: "orders:read-approved",
    input: z.strictObject({ number: z.string().trim().regex(/^SO-\d{1,9}$/i).describe('For example "SO-000123"') }),
    run: async (context, { number }) => {
      const found = await listOrders(context, listOrdersSchema.parse({ q: number }));
      const match = found.orders.find((order) => order.number === number.toUpperCase());
      if (!match) throw new AppError("NOT_FOUND", `There is no order ${number} that this user may see.`);
      const { status, warehouse, items, amounts, timeline, holdsStock } = await getOrder(context, match.id);
      return {
        ...orderRow(match),
        status,
        warehouse: warehouse.name,
        stockReserved: holdsStock,
        items: items.map(({ sku, name, quantity }) => ({ sku, name, quantity })),
        tax: money(amounts?.taxPaise),
        history: timeline.map(({ action, user, at }) => ({ action, by: user, at: formatDateTime(at) })),
      };
    },
  }),
  sales_report: tool({
    description:
      "Sales of the last 7, 30 or 90 days with GST, compared with the same number of days before, and the products with the highest sales.",
    label: "Sales report",
    permission: "metrics:revenue",
    input: z.strictObject({ days: z.literal(SALES_PERIODS).default(30) }),
    run: async (context, { days }) => {
      const { orders, valuePaise, previousPaise, topProducts } = await getSales(context, days, MAX_ROWS);
      return {
        days,
        orders,
        sales: money(valuePaise),
        salesOfDaysBefore: money(previousPaise),
        topProducts: topProducts.map((row) => ({ sku: row.sku, name: row.name, units: row.units, sales: money(row.valuePaise) })),
      };
    },
  }),
  search_customers: tool({
    description: "Finds active customers by name, code or city. For the orders of a customer, search orders by the customer's name.",
    label: "Customers",
    permission: "customers:manage",
    input: z.strictObject({ search: search.optional() }),
    run: async (context, { search: q }) => {
      const { customers, total } = await listCustomers(context, listCustomersSchema.parse({ q }));
      return { total, customers: customers.slice(0, MAX_ROWS).map(({ code, name, city }) => ({ code, name, city })) };
    },
  }),
};

/** Missing amounts are left out of the JSON, for roles that may not see them. */
const money = (paise: number | null | undefined) => (paise == null ? undefined : formatPaise(paise));

const orderRow = ({ number, status, customerName, totalPaise, createdAt, hasProblem }: OrderSummary) => ({
  number,
  status,
  customer: customerName,
  total: money(totalPaise),
  created: formatDateTime(createdAt),
  ...(hasProblem && { problemReported: true }),
});

/** Only the tools this role may use. The others are not even mentioned to the model. */
export function toolsFor(context: RequestContext): ToolDefinition[] {
  return Object.entries(TOOLS)
    .filter(([, { permission }]) => can(context.role, permission))
    .map(([name, { description, input }]) => ({
      type: "function",
      function: { name, description, parameters: z.toJSONSchema(input, { io: "input" }) },
    }));
}

export const toolLabel = (name: string): string | undefined => (Object.hasOwn(TOOLS, name) ? TOOLS[name]!.label : undefined);

/**
 * Runs a tool and returns JSON for the model. The permission is checked again here, because
 * a model can ask for a tool it was never offered. A refusal is an answer too: the model can
 * then explain it. Anything unexpected, such as a lost database, is thrown.
 */
export async function runTool(context: RequestContext, name: string, args: string): Promise<string> {
  try {
    if (!Object.hasOwn(TOOLS, name)) throw new AppError("NOT_FOUND", "There is no such tool.");
    const { permission, run } = TOOLS[name]!;
    authorize(context, permission);
    return JSON.stringify(await run(context, JSON.parse(args || "{}")));
  } catch (error) {
    if (error instanceof AppError && error.status < 500) return JSON.stringify({ error: error.message });
    if (error instanceof z.ZodError || error instanceof SyntaxError) {
      const issues = error instanceof z.ZodError ? error.issues.map(({ path, message }) => `${path.join(".")}: ${message}`) : [];
      return JSON.stringify({ error: "The arguments are not valid.", issues });
    }
    throw error;
  }
}
