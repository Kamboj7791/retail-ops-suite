# Database

This is the agreed design. Collections are added in the pull request that first uses
them. `companies`, `users`, `sessions` and `loginattempts`
exist today.

```mermaid
erDiagram
  COMPANY ||--o{ USER : employs
  COMPANY ||--o{ WAREHOUSE : owns
  COMPANY ||--o{ PRODUCT : sells
  COMPANY ||--o{ CUSTOMER : supplies
  PRODUCT ||--o{ INVENTORY : "stocked as"
  WAREHOUSE ||--o{ INVENTORY : holds
  INVENTORY ||--o{ STOCK_MOVEMENT : "changed by"
  USER ||--o{ STOCK_MOVEMENT : performs
  ORDER |o--o{ STOCK_MOVEMENT : causes
  CUSTOMER ||--o{ ORDER : places
  WAREHOUSE ||--o{ ORDER : fulfils
  ORDER ||--|{ ORDER_ITEM : embeds
  USER ||--o{ AI_USAGE_LOG : generates
  INVENTORY {
    ObjectId companyId
    ObjectId productId
    ObjectId warehouseId
    int available "never below 0"
    int reserved "never below 0"
  }
  STOCK_MOVEMENT {
    ObjectId companyId
    string type
    int availableDelta
    int reservedDelta
    string reason
    ObjectId userId
    ObjectId orderId "order movements only"
    date createdAt
  }
  ORDER {
    ObjectId companyId
    string number
    string status
    int totalPaise
    array items
    array timeline
  }
```

## Indexes

| Collection | Index | Serves |
|---|---|---|
| companies | `slug` unique | Seed script |
| users | `companyId, name` | Team list |
| warehouses | `companyId, code` unique | Lookup |
| products | `companyId, sku` unique | Lookup, SKU sort |
| products | `companyId, searchKeys` | Prefix search on name words and SKU |
| products | `companyId, category, name` | Category filter |
| inventory | `companyId, productId, warehouseId` unique | Stock updates, stock per product |
| inventory | `companyId, warehouseId, available` | Stock per warehouse |
| stockMovements | `companyId, createdAt` | History |
| stockMovements | `companyId, productId, createdAt` | Product history, sales rate |
| stockMovements | `companyId, orderId, type, productId, warehouseId` unique, partial | Blocks duplicate order movements |
| customers | `companyId, name` | Search |
| orders | `companyId, number` unique | Lookup |
| orders | `companyId, status, createdAt` | Order list, pending orders |
| orders | `companyId, status, totalPaise` | "Pending above 50,000" |
| orders | `companyId, customerId, createdAt` | Customer history |
| aiUsageLogs | `companyId, userId, createdAt` | Usage, rate limit |
| idempotencyKeys | `companyId, userId, key` unique | Replay |

Some indexes cannot start with `companyId`:

- `users.email` is unique across companies, because login happens before the company
  is known.
- Sessions are looked up by id, which is how the user and company become known.
- Login attempts are keyed by account and IP address, for the same reason.
- Expiry (TTL) indexes must have exactly one field.

## Company separation

1. `companyId` comes from the signed-in user.
2. Services wrap every filter in `scoped(context, filter)`, which sets `companyId` last,
   so it cannot be overridden.
3. The `tenantScope` plugin refuses any query, aggregation, join or bulk write that is
   not limited to one company, before it reaches the database.
4. Records named in a request (customer, product, warehouse) are loaded within the
   company first. Another company's id gives 404, the same as an id that does not exist.

## Stock rules

| Action | Order status | Available | Reserved |
|---|---|---|---|
| Approve | submitted to approved | - qty | + qty |
| Reject | submitted to rejected | | |
| Pack | approved to packed | | |
| Dispatch | packed to dispatched | | - qty |
| Cancel | approved or packed to cancelled | + qty | - qty |

Each action is one transaction:

1. Claim the idempotency key.
2. Change the order, matching on its expected current status.
3. Update each stock record, in product order, with the condition in the filter:
   `{ available: { $gte: qty } }` to reserve, `{ reserved: { $gte: qty } }` to
   dispatch or release. No match means abort.
4. Insert the stock movements.
5. Save the response with the idempotency key and commit.

**Two approvals for the last units.** Both update the same stock record, so MongoDB
gives one a write conflict. The driver aborts and reruns it with a new snapshot; the
condition no longer matches, and it fails with `INSUFFICIENT_STOCK`.

**Retries.** `withTransaction` relies on the driver to retry transient errors and
unknown commit results. The driver would keep trying for 120 seconds, so the helper
stops new attempts after 10. Business errors are never retried.

**Lost connections.** If the network fails mid-transaction, nothing is saved, but the
abort may never reach MongoDB. The server then keeps the touched records locked until
its transaction limit, 60 seconds by default. Until then, writes to those records fail
with `503 SERVICE_UNAVAILABLE` and change nothing. Retrying later is safe.

**Last line of defence.** A collection validator requires `available` and `reserved`
to be integers of at least 0, whatever the application does.

## Stock movement uniqueness

The unique index applies only to movements that have an `orderId`:

- **Several items:** `productId` is in the key, so each item has its own movement.
  Repeated lines for one product are merged when the order is saved.
- **Several warehouses:** `warehouseId` is in the key. It is redundant while an order
  has one warehouse, and stays correct if split shipments are added.
- **Manual adjustments:** they have no `orderId`, so identical ones are allowed.
  Accidental repeats are caught by the idempotency key instead.
- **Duplicates:** an order can be approved, dispatched or cancelled only once, so a
  second movement of the same type for the same item is always an error.

## Idempotency

The browser creates one key per user action and reuses it for retries. The server
stores the key with a SHA-256 hash of the method, path and validated body.

| Situation | Result |
|---|---|
| Same key, same request | The saved response is returned; nothing runs again |
| Same key, different request | `422 IDEMPOTENCY_KEY_REUSED` |
| Same key, at the same moment | The unique index makes one conflict; its retry finds the saved response |
| First attempt failed | The key rolled back with everything else, so a retry runs normally |
| New key, order already changed | `409 CONFLICT` from the status condition |
