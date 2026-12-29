import { authedHandler } from "@/server/http/authed-handler";
import { readJson } from "@/server/http/read-json";
import { readQuery } from "@/server/http/read-query";
import { createProductSchema, listProductsSchema } from "@/server/modules/products/schema";
import { createProduct, listProducts } from "@/server/modules/products/service";

export const GET = authedHandler(async ({ request, context }) =>
  Response.json(await listProducts(context, readQuery(request, listProductsSchema))),
);

export const POST = authedHandler(async ({ request, context }) =>
  Response.json(await createProduct(context, await readJson(request, createProductSchema)), { status: 201 }),
);
