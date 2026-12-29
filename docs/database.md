# Database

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
    int previousQuantity
    int quantityChange
    int newQuantity
    string reason
    ObjectId userId
    int reservedChange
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
| products | `companyId, status, name, _id` | Default list, one page at a time |
| products | `companyId, status, category, name, _id` | Category filter |
| inventory | `companyId, productId, warehouseId` unique | Stock updates, stock per product |
| inventory | `companyId, warehouseId, productId` | Stock per warehouse |
| stockmovements | `companyId, createdAt, _id` | History |
| stockmovements | `companyId, productId, createdAt, _id` | Product history |
| stockmovements | `companyId, warehouseId, createdAt, _id` | Warehouse history |
| stockmovements | `companyId, type, createdAt, _id` | History of one type; dispatches for the run-out forecast |
| stockmovements | `companyId, orderId, type, productId, warehouseId` unique, partial | Blocks duplicate order movements; finds an order's reservation |
| customers | `companyId, code` unique | Lookup |
| customers | `companyId, status, name, _id` | Default list |
| customers | `companyId, searchKeys` | Prefix search on name, code, city, email, phone |
| orders | `companyId, number` unique | No repeated order number |
| orders | `companyId, createdAt, _id` | Order list |
| orders | `companyId, status, createdAt, _id` | Orders in one status |
| orders | `companyId, status, totalPaise, _id` | One status by value, such as "pending above 50,000" |
| orders | `companyId, totalPaise, _id` | Orders by value, in any status |
| orders | `companyId, customerId, createdAt, _id` | Orders of one customer |
| orders | `companyId, searchKeys` | Prefix search on number and customer |
| aiusagelogs | `companyId, createdAt` | A company's assistant usage |
| idempotencykeys | `companyId, userId, key` unique | Replay |
| idempotencykeys | `createdAt`, TTL 24 hours | Clean-up |

Some indexes cannot start with `companyId`:

- `users.email` is unique across companies, because login happens before the company
  is known.
- Sessions are looked up by id, which is how the user and company become known.
- Login attempts are keyed by account and IP address, for the same reason. The same collection
  counts each user's questions to the assistant.
- Expiry (TTL) indexes must have exactly one field.

## Company separation

1. `companyId` comes from the signed-in user.
2. Services wrap every filter in `scoped(context, filter)`, which sets `companyId` last,
   so it cannot be overridden.
3. The `tenantScope` plugin refuses any query, aggregation, join or bulk write that is
   not limited to one company, before it reaches the database.
4. Records named in a request (customer, product, warehouse) are loaded within the
   company first. Another company's id gives 404, the same as an id that does not exist.

## Inventory

- One `inventory` record holds the stock of one product in one warehouse. No record means
  no stock. The first delivery creates it.
- `available` is free to sell. `reserved` is promised to approved orders. The total is
  their sum and is not stored, so it can never disagree.
- An adjustment changes `available` only. Orders change both, see below.

**Adjusting.** One transaction claims the idempotency key, checks that the product and the
warehouse belong to the company and are in use, changes the stock, and inserts the
movement. Removing stock puts the condition in the update itself,
`{ available: { $gte: quantity } }`, so two people cannot both take the last units.

**History.** Each movement stores the quantity before, the change and the quantity after, for
available and for reserved units, and is refused if they do not add up. Entries from before
reservations have no reserved numbers; they count as 0, which is what they were. The `appendOnly` plugin refuses every update and
delete on the model, and the API has no route for either.

**Searching products.** `searchKeys` holds the lowercase words of the name and SKU. Each
typed word must match the start of one of them. The pattern is anchored and escaped, so
it can use the index. A word in the middle of another is not found.

**Paging.** The product list uses page numbers. History continues from the last entry
instead, so deep pages stay fast and new entries do not shift them.

**Stock totals in the product list.** Totals are joined after one page has been chosen.
Filtering by warehouse or low stock, or sorting by available stock, needs the join for
every matching product first. That is fine for thousands of products; far beyond that,
the total should be stored on the product.

## Orders

**Amounts.** All amounts are whole paise and all rates whole basis points (18% is 1800), so
no fraction is ever stored. For each line, in this order:

1. gross = unit price × quantity
2. discount = gross × discount rate, rounded to the nearest paisa, half up
3. GST = (gross − discount) × GST rate, rounded the same way
4. total = gross − discount + GST

The order totals are the sums of its lines, so the lines always add up to the total.
`src/lib/pricing.ts` does this for both the form and the server. The form only estimates;
the server calculates again from database prices and ignores anything else.

**Copies.** An order keeps its own copy of the product name, SKU, price and GST rate, and of
the customer's details. Submitting refreshes the customer copy and refuses if a product
changed since the draft was saved. After that, no later change to a product or customer
reaches the order.

**Numbers.** `companies.lastOrderNumber` goes up in the same transaction that inserts the
order. Two orders created together both write the company record, so one waits and retries.
A failed order gives its number back. The unique index would refuse a repeat regardless.

**Status changes.** The update matches on the expected status and version, so of several
simultaneous changes only one succeeds. It adds an entry to `timeline` in the same write:
action, previous status, new status, user, time and reason.

**What the model refuses.** Whatever code runs the update, it can only add to `timeline`,
can only change agreed contents when it matches on `status: "DRAFT"`, can only set reported
units, packed units and the shipment in the status where they belong, and can never replace
or delete an order. As with stock history, direct database access is not covered.

**Older products.** Products from before GST rates existed have none. `npm run db:seed` sets
18% on those and leaves every other rate alone. Run it once when updating.

## Stock rules for orders

Physical stock = available + reserved. Only these actions change stock:

| Action | Order status | Available | Reserved | Physical | History entry |
|---|---|---|---|---|---|
| Approve | submitted to approved | - qty | + qty | | `RESERVE` |
| Dispatch | packed to dispatched | | - qty | - qty | `DISPATCH` |
| Cancel | approved or packed to cancelled | + good units | - qty | - lost units | `RELEASE`, `WRITE_OFF` |

Available stock goes down once, at approval. Physical stock goes down once, at dispatch. The
code is in `src/server/modules/orders/stock.ts`. Each action is one transaction:

1. Claim the idempotency key.
2. Change the order, matching on its expected status and version.
3. Read the stock of every item. If any is short, refuse the whole order.
4. Update all stock records in one bulk write, each with its condition in the filter:
   `{ available: { $gte: qty } }` to reserve, `{ reserved: { $gte: qty } }` to dispatch or
   release. If fewer records changed than expected, abort.
5. Insert the stock movements.
6. Save the response with the idempotency key and commit.

**What must always be true.** The reserved stock of a product in a warehouse equals the sum
over the approved and packed orders that hold it. The tests check this after every case.

**Two approvals for the last units.** Both update the same stock record, so MongoDB
gives one a write conflict. The driver aborts and reruns it with a new snapshot; now the
stock is short, and it fails with `INSUFFICIENT_STOCK`. Transactions never wait for each
other's locks, so orders that share products in a different order cannot deadlock.

**Older approved orders.** Orders approved before reservations existed have no `RESERVE`
movement. That is how they are recognised; nothing assumes they hold stock.
`npm run db:reconcile` reserves for them with the same function as an approval, one order per
transaction. The new entries in the order and stock histories are made by the system
(`userId: null`), carry the time of the reservation and the reason "Legacy stock reservation",
and refer to the person who approved the order in `approvedBy`. Both models refuse an entry
without a user anywhere else. The approval, prices and earlier movements stay as they are.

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
stores the key with a SHA-256 hash of the operation and its validated input. Keys belong to
one user and are kept for 24 hours.

| Situation | Result |
|---|---|
| Same key, same request | The saved response is returned; nothing runs again |
| Same key, different request | `422 IDEMPOTENCY_KEY_REUSED` |
| Same key, at the same moment | The unique index makes one conflict; its retry finds the saved response |
| First attempt failed | The key rolled back with everything else, so a retry runs normally |
| New key, order already changed | `409 CONFLICT` from the status or version condition |
