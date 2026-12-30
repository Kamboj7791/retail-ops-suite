# Architecture

```mermaid
flowchart TD
  Browser --> Brand["Front page and brand page: static"]
  Browser --> Pages["Suite pages: Server Components"]
  Browser --> API["/api/v1 route handlers"]
  Pages --> Ctx["Request context: user, company, role"]
  API --> Ctx
  Ctx --> Services["Services: every business rule"]
  Chat["Assistant tools, read-only"] --> Services
  API --> Chat
  Chat <--> OpenRouter
  Services --> Tx["withTransaction"]
  Services --> Models["Company-scoped models"]
  Tx --> Mongo[(MongoDB replica set)]
  Models --> Mongo
```

## Folders

| Path | Contents |
|---|---|
| `src/app` | Pages and thin route handlers; no business rules |
| `src/app/saanjh` | The brand page, with its own fonts, icon and drawings |
| `src/server/auth` | Sign-in, sessions, request context, permissions |
| `src/server/db` | Connection, transactions, models, company scoping |
| `src/server/errors` | `AppError` and the mapping from any thrown value |
| `src/server/http` | Route wrapper and request body parsing |
| `src/server/modules` | One folder per domain: service and schemas |
| `src/components`, `src/lib` | UI; lint forbids importing `src/server` here |
| `src/config` | Environment validation |
| `tests/unit`, `tests/integration` | Without and with a database |

## Rules

1. Route handlers parse input, call one service and return its result.
2. The company comes from the signed-in user, never from the request.
3. Pages, the API and the assistant call the same services, so a rule exists once.
4. Request bodies use strict schemas: an unexpected field is an error.

## Errors

Services throw `AppError(code, message)`. `apiHandler` turns every failure into:

```json
{ "error": { "code": "INSUFFICIENT_STOCK", "message": "...", "details": {}, "requestId": "..." } }
```

Unexpected errors return a generic message. The full error goes to the server log
under the same `requestId`.

## Inventory API

| Request | Purpose | Roles |
|---|---|---|
| `GET /api/v1/products` | Search, filter, sort, page | All |
| `POST /api/v1/products` | Create | Admin |
| `GET /api/v1/products/:id` | One product with stock per warehouse | All |
| `PATCH /api/v1/products/:id` | Edit, archive, restore | Admin |
| `GET /api/v1/warehouses` | List with totals | All |
| `POST /api/v1/warehouses` | Create | Admin |
| `PATCH /api/v1/warehouses/:id` | Edit, activate, deactivate | Admin |
| `POST /api/v1/stock-adjustments` | Change stock; needs an `Idempotency-Key` header | Admin, Warehouse |
| `GET /api/v1/stock-movements` | History | All |
| `GET /api/v1/inventory/overview` | Overview figures | All |

## Orders API

| Request | Purpose | Roles |
|---|---|---|
| `GET /api/v1/customers` | Search, filter, sort, page | Admin, Sales |
| `POST /api/v1/customers` | Create | Admin, Sales |
| `GET /api/v1/customers/:id` | One customer | Admin, Sales |
| `PATCH /api/v1/customers/:id` | Edit, archive, restore | Admin, Sales |
| `GET /api/v1/orders` | Search, filter, sort, page | All; Warehouse from approved onwards |
| `POST /api/v1/orders` | Create a draft | Admin, Sales |
| `GET /api/v1/orders/:id` | One order with history and allowed actions | All; Warehouse from approved onwards |
| `PATCH /api/v1/orders/:id` | Replace the contents of a draft | Admin, the creator |
| `POST /api/v1/orders/:id/:action` | `submit`, `withdraw`, `approve`, `reject`, `report`, `pack`, `dispatch`, `deliver`, `cancel` | See below |
| `GET /api/v1/inventory/availability` | Stock of some products in one warehouse | All |

Every `POST` and `PATCH` on orders needs an `Idempotency-Key` header. Every change to an
existing order also sends the `version` it was based on; an old version gives 409.

Pages keep their filters in the address, so a filtered list can be shared and the back
button works. A wrong filter in a page address is ignored; in the API it is an error.

## Dashboard and assistant API

| Request | Purpose | Roles |
|---|---|---|
| `GET /api/v1/dashboard?days=7\|30\|90` | Every figure on the home page | All; Warehouse without amounts and sales |
| `POST /api/v1/assistant` | Ask a question; the answer is streamed | All |

In `GET /api/v1/orders`, `min` and `max` filter by total in whole rupees. Warehouse gets 403
for these and for sorting by total, because the result would reveal the amounts.

## Order workflow

```mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> Submitted: submit
  Submitted --> Draft: withdraw
  Submitted --> Approved: approve
  Submitted --> Rejected: reject, with reason
  Draft --> Cancelled: cancel, with reason
  Submitted --> Cancelled: cancel, with reason
  Approved --> Packed: pack
  Packed --> Dispatched: dispatch
  Dispatched --> Delivered: deliver
  Approved --> Approved: report a problem
  Approved --> Cancelled: cancel, with reason
  Packed --> Cancelled: cancel, with reason
```

| Action | Who | Also needed | Stock |
|---|---|---|---|
| Submit | Creator, admin | Customer and warehouse active, prices and GST rates unchanged | |
| Withdraw | Creator, admin | | |
| Approve | Admin | Warehouse active, enough stock for every product | Reserved |
| Reject | Admin | A reason | |
| Report a problem | Admin, warehouse | A reason, and the damaged or missing units | |
| Pack | Admin, warehouse | An exact count of every product | |
| Dispatch | Admin, warehouse | A carrier; a tracking reference is optional | Leaves the building |
| Deliver | Admin, warehouse | | |
| Cancel a draft or submitted order | Creator, admin | A reason | |
| Cancel an approved or packed order | Admin | A reason; damaged units, if any were reported | Released |

**Damaged or missing units.** If the warehouse has spare units, staff record the damage as a
normal adjustment, which lowers available stock, and pack the order with good units. If not,
they report the problem. The units stay reserved, so no other order can get them. The admin
then cancels and confirms how many units are lost: those leave stock, the rest become
available, in one transaction. The server refuses to cancel a reported order without that
number. Units damaged in a packed order can be entered the same way.

The table in `src/server/modules/orders/rules.ts` is the whole workflow: a change that is
not in it cannot happen. The server also uses it to tell the page which buttons to show.

## Authentication

- Auth.js credentials sign-in. Passwords are hashed with scrypt (32 MB, random salt).
  The cost is stored with each hash, so it can be raised later.
- An unknown email, a wrong password and a deactivated account get the same answer after
  the same amount of work.
- The session is an encrypted JWT in an `HttpOnly`, `SameSite=Lax` cookie, and `Secure`
  on HTTPS. It ends 12 hours after sign-in.
- Each sign-in creates a record in `sessions`, and the cookie carries only its id.
  `getContext` loads the record and its user on every request. It refuses a session with
  no record, an inactive user or a different `sessionVersion`.
- Signing out deletes the record before clearing the cookie, so copies of the cookie stop
  working. If the deletion fails, the user sees an error and stays signed in. Auth.js's own
  sign-out URL is disabled because it hides that failure.
- Role changes apply on the next request. Deactivation raises `sessionVersion`, so
  reactivating someone does not revive their old sessions.
- Emails are trimmed and lowercased by one function, used by sign-in and the User model. A
  unique index covers all companies.
- Changes sent from another website are refused by comparing `Origin` with `Host`.

### Login limits

Attempts are counted in MongoDB, because serverless instances share no memory. Each
window lasts 15 minutes.

| Counter | Limit | Stops |
|---|---|---|
| One address, one account | 5 | Guessing a password |
| One address | 30 | Trying many accounts |
| One account | 50 | Guessing from many addresses |

Attempts are counted before the password is checked, so parallel guesses gain nothing.
A blocked address stops adding to the account counter, so it cannot lock out the owner.
Only hashes of emails and addresses are stored.

## Authorisation

`src/server/auth/permissions.ts` is the only list of who may do what. Services call
`authorize(context, permission)`; pages use `can` only to decide what to show.

| Permission | Admin | Sales | Warehouse |
|---|:-:|:-:|:-:|
| Manage the team | ✓ | | |
| View products and stock | ✓ | ✓ | ✓ |
| Manage products and warehouses | ✓ | | |
| Adjust stock | ✓ | | ✓ |
| Manage customers | ✓ | ✓ | |
| View orders | all | all | approved onwards, also if cancelled later |
| Create, edit and submit orders | any | own | |
| Approve, reject, cancel after approval | ✓ | | |
| Pack, dispatch, mark delivered | ✓ | | ✓ |
| View revenue and order amounts | ✓ | ✓ | |
| Ask the assistant | ✓ | ✓ | ✓ |
| View the assistant's usage | ✓ | | |

Admins cannot change their own role or access, and two admins cannot remove each other at
the same moment, so a company always keeps an admin.

## Dashboard

`src/server/modules/dashboard` combines reports that belong to their own domains: order totals
and sales in `orders/reports.ts`, the run-out forecast in `inventory/run-out.ts`. The
assistant uses the same reports, so both give the same figures.

- **Order value:** approved, packed, dispatched and delivered orders, with GST.
- **Pending value:** drafts and submitted orders.
- **Sales trend and top products:** the same orders as order value, by the day they were created,
  in Indian time.
- **Days left:** available stock ÷ average daily dispatches over the last 30 days.

For a role without `metrics:revenue` the server does not run the sales queries at all.

## Assistant

```mermaid
sequenceDiagram
  participant B as Browser
  participant S as Assistant service
  participant M as OpenRouter
  participant T as Tool and its service
  B->>S: Question and the last messages
  S->>S: Sign-in, role, input, rate limit
  S->>M: Messages and the tools this role may use
  M-->>S: Wants a tool, with arguments
  S->>T: Validated arguments, the user's own context
  T-->>S: Short result, limited to one company
  S->>M: The result
  M-->>B: Answer, piece by piece
  S->>S: Record tokens and outcome
```

| Tool | Reads | Roles |
|---|---|---|
| `low_stock_products` | Products at or below their reorder level | All |
| `products_running_out` | Run-out forecast | All |
| `search_products` | Products by name or SKU | All |
| `warehouse_stock` | Units per warehouse | All |
| `order_totals` | Orders per status, and their value | All; amounts for Admin, Sales |
| `search_orders` | Orders by status, customer, value, date | All; Warehouse as in the order list |
| `order_details` | One order by number | All; Warehouse as in the order list |
| `sales_report` | Sales and top products | Admin, Sales |
| `search_customers` | Customers, without contact details | Admin, Sales |

- **It cannot change anything.** No tool writes. This does not depend on the model obeying its
  instructions: an instruction hidden in a customer name has nothing to call.
- **The model never supplies a query, a collection name or a company.** Arguments pass a strict
  schema, and the company comes from the signed-in user.
- **Roles are checked twice.** A tool the role may not use is not offered, and is refused
  if the model asks for it anyway. The service then checks again.
- **Limits.** 8 questions per 5 minutes and 60 per day for each user, counted in MongoDB. Per
  question: 5 requests to the model, 4 tools per request, 2,000 answer tokens, 50 seconds.
- **Failures.** OpenRouter tries the fallback models by itself. If all fail, the user reads
  whether the service is busy, too slow or not available, and can ask again. Provider messages
  go to the server log only.
- **Streaming.** One JSON event per line. "Stop", or leaving the page, also stops the model.
- **Usage.** `aiusagelogs` keeps the user, model, tokens and outcome of each question, never its
  text. Admins see their company's total.
- **Output.** Shown as plain text, never as HTML.

## Brand page

`/saanjh` is static and uses neither the database nor the session.

- **One drawing, many states.** `Lamp` and `Terrace` are drawn in code. The lamp follows one CSS
  property, `--light`, from 0 (disc lowered, off) to 1 (raised, full). The scroll scene, the
  slider and the still pictures all set that same property.
- **The scroll scene.** `evening-scene.module.scss` stacks the three pictures of the evening and holds
  them with `position: sticky`. `evening-scene.tsx` moves a GSAP timeline along with the scroll
  position. The page has its final height before any script runs, so nothing jumps.
- **Still version.** The same markup without the media query
  `(prefers-reduced-motion: no-preference) and (scripting: enabled)` is three pictures side by side.
  Turning on reduced motion while the page is open switches to it.
- **Interactions.** The slider that lifts the disc and the choice of finish are native inputs, so
  they work with keyboard and screen readers. The finish needs no script.
- **Fonts.** `साँझ` uses a file with only its four characters: 4 KB, where all of Devanagari takes 69 KB.
