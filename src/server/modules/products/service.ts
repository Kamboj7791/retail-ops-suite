import "server-only";
import type { PipelineStage, Types } from "mongoose";
import { PAGE_SIZE, type ProductStatus, type StockStatus, stockStatus } from "@/lib/inventory";
import type { RequestContext } from "@/server/auth/context";
import { authorize } from "@/server/auth/permissions";
import { onDuplicate } from "@/server/db/duplicate-key";
import { InventoryModel } from "@/server/db/models/inventory";
import { type Product, ProductModel } from "@/server/db/models/product";
import { WarehouseModel } from "@/server/db/models/warehouse";
import { notFound, parseId } from "@/server/db/object-id";
import { scoped, type TenantContext } from "@/server/db/tenant-scope";
import { withTransaction } from "@/server/db/transaction";
import type { CreateProductInput, ListProductsQuery, UpdateProductInput } from "./schema";
import { buildSearchKeys, searchFilter } from "../search";

export type ProductSummary = {
  id: string;
  sku: string;
  name: string;
  category: string;
  pricePaise: number;
  taxRateBps: number;
  reorderLevel: number;
  status: ProductStatus;
  /** In the warehouse filtered by, or in all warehouses. */
  available: number;
  reserved: number;
  /** Always judged on all warehouses together, like the reorder level. */
  stockStatus: StockStatus;
};

export type ProductPage = { products: ProductSummary[]; total: number; page: number; pageCount: number };

export type WarehouseStock = {
  warehouseId: string;
  code: string;
  name: string;
  active: boolean;
  available: number;
  reserved: number;
};

export type ProductDetail = ProductSummary & { description: string; stock: WarehouseStock[] };

type ProductRow = Product & { _id: Types.ObjectId; available: number; reserved: number; companyAvailable: number };

const SORT_FIELDS = {
  name: "name",
  sku: "sku",
  category: "category",
  price: "pricePaise",
  available: "available",
} as const;

export async function listProducts(context: RequestContext, query: ListProductsQuery): Promise<ProductPage> {
  authorize(context, "products:read");
  const warehouseId = query.warehouse ? await ownWarehouseId(context, query.warehouse) : undefined;

  const match: PipelineStage.Match = {
    $match: scoped(context, {
      ...(query.status !== "ALL" && { status: query.status }),
      ...(query.category && { category: query.category }),
      ...searchFilter(query.q),
    }),
  };
  const addStock = withStock(context, warehouseId);
  // Joining stock is only needed for every product when it decides which rows to show.
  // Otherwise the index picks one page first, and only that page is joined.
  const stockDecides = Boolean(warehouseId || query.stock || query.sort === "available");
  const candidates: PipelineStage[] = [
    match,
    ...(stockDecides ? addStock : []),
    ...(warehouseId ? [{ $match: { "stock.0": { $exists: true } } }] : []),
    ...(query.stock === "low" ? [IS_LOW] : []),
  ];

  const direction = query.dir === "asc" ? 1 : -1;
  const [rows, counted] = await Promise.all([
    ProductModel.aggregate<ProductRow>([
      ...candidates,
      { $sort: { [SORT_FIELDS[query.sort]]: direction, _id: direction } },
      { $skip: (query.page - 1) * PAGE_SIZE },
      { $limit: PAGE_SIZE },
      ...(stockDecides ? [] : addStock),
    ]),
    ProductModel.aggregate<{ total: number }>([...candidates, { $count: "total" }]),
  ]);

  const total = counted[0]?.total ?? 0;
  return {
    products: rows.map(toSummary),
    total,
    page: query.page,
    pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)),
  };
}

export async function listCategories(context: RequestContext): Promise<string[]> {
  authorize(context, "products:read");
  return (await ProductModel.distinct("category", scoped(context))).sort();
}

/** Active products at or below their reorder level, most urgent first. */
export async function findLowStock(context: RequestContext, limit: number) {
  authorize(context, "stock:read");
  const low: PipelineStage[] = [
    { $match: scoped(context, { status: "ACTIVE" as const }) },
    ...withStock(context),
    IS_LOW,
  ];
  const [rows, counted] = await Promise.all([
    ProductModel.aggregate<ProductRow>([
      ...low,
      // How much of the reorder level is left; a level of 0 can only be low at 0.
      { $set: { left: { $divide: ["$available", { $max: ["$reorderLevel", 1] }] } } },
      { $sort: { left: 1, reorderLevel: -1, _id: 1 } },
      { $limit: limit },
    ]),
    ProductModel.aggregate<{ total: number }>([...low, { $count: "total" }]),
  ]);
  return { products: rows.map(toSummary), total: counted[0]?.total ?? 0 };
}

export async function getProduct(context: RequestContext, id: string): Promise<ProductDetail> {
  authorize(context, "products:read");
  const product = await ProductModel.findOne(scoped(context, { _id: parseId(id, "Product") })).lean();
  if (!product) throw notFound("Product");

  const [warehouses, records] = await Promise.all([
    WarehouseModel.find(scoped(context), "code name active").sort({ code: 1 }).lean(),
    InventoryModel.find(scoped(context, { productId: product._id })).lean(),
  ]);
  const stock = warehouses.flatMap(({ _id, code, name, active }) => {
    const record = records.find(({ warehouseId }) => warehouseId.equals(_id));
    if (!active && !record) return [];
    const quantities = { available: record?.available ?? 0, reserved: record?.reserved ?? 0 };
    return [{ warehouseId: _id.toString(), code, name, active, ...quantities }];
  });

  const available = stock.reduce((sum, row) => sum + row.available, 0);
  const reserved = stock.reduce((sum, row) => sum + row.reserved, 0);
  return {
    ...toSummary({ ...product, available, reserved, companyAvailable: available }),
    description: product.description,
    stock,
  };
}

export async function createProduct(context: RequestContext, input: CreateProductInput): Promise<{ id: string }> {
  authorize(context, "products:manage");
  const product = await new ProductModel({
    ...input,
    companyId: context.companyId,
    searchKeys: buildSearchKeys(input.name, input.sku),
  })
    .save()
    .catch(onDuplicate(`Another product already uses the SKU ${input.sku}.`));
  return { id: product._id.toString() };
}

/** Also archives and restores, through `status`. */
export async function updateProduct(
  context: RequestContext,
  id: string,
  changes: UpdateProductInput,
): Promise<{ id: string }> {
  authorize(context, "products:manage");
  const filter = scoped(context, { _id: parseId(id, "Product") });

  await withTransaction(async (session) => {
    // The search keys depend on both name and SKU, and a change may bring only one.
    const product = await ProductModel.findOne(filter, "name sku", { session }).lean();
    if (!product) throw notFound("Product");
    const searchKeys = buildSearchKeys(changes.name ?? product.name, changes.sku ?? product.sku);
    await ProductModel.updateOne(filter, { $set: { ...changes, searchKeys } }, { session, runValidators: true });
  }).catch(onDuplicate(`Another product already uses the SKU ${changes.sku}.`));

  return { id };
}

const IS_LOW: PipelineStage.Match = { $match: { $expr: { $lte: ["$companyAvailable", "$reorderLevel"] } } };

/** Joins stock totals: for one warehouse if given, and always for the whole company. */
function withStock({ companyId }: TenantContext, warehouseId?: Types.ObjectId) {
  const shown = warehouseId
    ? { $filter: { input: "$allStock", cond: { $eq: ["$$this.warehouseId", warehouseId] } } }
    : "$allStock";
  return [
    {
      $lookup: {
        from: InventoryModel.collection.name,
        localField: "_id",
        foreignField: "productId",
        pipeline: [{ $match: { companyId } }],
        as: "allStock",
      },
    },
    { $set: { stock: shown } },
    {
      $set: {
        available: { $sum: "$stock.available" },
        reserved: { $sum: "$stock.reserved" },
        companyAvailable: { $sum: "$allStock.available" },
      },
    },
    { $unset: "allStock" },
  ] satisfies PipelineStage[];
}

async function ownWarehouseId(context: TenantContext, id: string): Promise<Types.ObjectId> {
  const warehouse = await WarehouseModel.findOne(scoped(context, { _id: parseId(id, "Warehouse") }), "_id").lean();
  if (!warehouse) throw notFound("Warehouse");
  return warehouse._id;
}

function toSummary(row: ProductRow): ProductSummary {
  return {
    id: row._id.toString(),
    sku: row.sku,
    name: row.name,
    category: row.category,
    pricePaise: row.pricePaise,
    taxRateBps: row.taxRateBps,
    reorderLevel: row.reorderLevel,
    status: row.status,
    available: row.available,
    reserved: row.reserved,
    stockStatus: stockStatus(row.companyAvailable, row.reorderLevel),
  };
}
