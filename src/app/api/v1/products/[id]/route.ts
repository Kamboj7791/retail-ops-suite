import { authedHandler } from "@/server/http/authed-handler";
import { readJson } from "@/server/http/read-json";
import { updateProductSchema } from "@/server/modules/products/schema";
import { getProduct, updateProduct } from "@/server/modules/products/service";

export const GET = authedHandler<{ id: string }>(async ({ context, params }) =>
  Response.json({ product: await getProduct(context, params.id) }),
);

export const PATCH = authedHandler<{ id: string }>(async ({ request, context, params }) =>
  Response.json(await updateProduct(context, params.id, await readJson(request, updateProductSchema))),
);
