# Godown

A multi-tenant retail operations suite: inventory and orders for companies that
supply retail stores, with one login, one database and one set of stock rules.

> **Status:** in progress. The table below is the source of truth for what works today.

| Area | Status |
|---|---|
| Project setup, database layer, error handling, CI configuration | Done |
| Sign-in, roles, company separation, team management | Done |
| Inventory: products, warehouses, stock adjustments, history | Done |
| Customers and orders: drafts, approval workflow, history | Done |
| Stock reservation, packing, dispatch, delivery | Done |
| Company dashboard: order value, sales, low stock, run-out forecast | Done |
| AI assistant: streamed answers from live data, read-only | Done; tested with simulated model replies |
| Deployment | Prepared, not deployed yet |
| Brand page (Saanjh) | Not started |

## Setup

Requires Node.js 22 or newer. MongoDB does not need to be installed.

```bash
npm ci
cp .env.example .env.local   # then fill in AUTH_SECRET and SEED_PASSWORD
npm run db:dev      # terminal 1: local MongoDB replica set on port 27018
npm run db:seed     # terminal 2: demo companies, stock and orders
npm run dev         # terminal 2: http://localhost:3000
```

`GET /api/v1/health` answers `{"status":"ok"}` when the app can reach the database.

### Demo accounts

Every account uses the `SEED_PASSWORD` you chose. The companies and people are fictional.

| Role | Meridian Homeware Supply | Kaveri Pantry Traders |
|---|---|---|
| Admin | `admin@meridian.example` | `admin@kaveri.example` |
| Sales | `sales@meridian.example` | `sales@kaveri.example` |
| Warehouse | `warehouse@meridian.example` | `warehouse@kaveri.example` |

Each company gets 120 products, its own warehouses (3 and 2), 40 customers, 1,050 orders in
every status and about 7,000 stock movements over five months. The orders are played through
time under the application's own rules, so reservations, stock and history agree. The records
are the same on every machine; dates count back from today, and database ids differ.

Running `npm run db:seed` again restores the accounts and signs them out. It never deletes or
changes other records: a company that has products, customers or orders keeps them as they
are, and only products without a GST rate get 18%. A company whose stock changed in the last
60 days gets no demo orders, because they would contradict its stock history.

**Starting over with fresh demo data.** This deletes everything in that database, so only do
it with a demo database:

- *Local:* stop `npm run db:dev`, delete the folder `.data/mongodb`, start it again and run
  `npm run db:seed`.
- *MongoDB Atlas:* leave the old database alone. Put a new database name in `MONGODB_URI`, run
  `npm run db:seed`, check the result, and drop the old database in Atlas afterwards.

### Updating from a version without stock reservations

Orders approved by that version hold no stock. The app says so on each of them and refuses to
pack them. After updating, run:

```bash
npm run db:reconcile
```

It reserves stock for each of them, oldest first, whole orders only, and lists the ones there
is not enough stock for. Those stay as they are: restock and run it again, or cancel them.
Running it twice does no harm. The history shows these reservations as made by the system, at
the time you ran it, and names who had approved the order.

### Commands

| Command | Purpose |
|---|---|
| `npm run lint` | ESLint; warnings fail |
| `npm run typecheck` | Route types, then TypeScript |
| `npm test` | Unit and integration tests |
| `npm run build` | Production build; needs no secrets |
| `npm run db:seed` | Create indexes and any missing demo data |
| `npm run db:reconcile` | Reserve stock for orders approved by an older version |
| `npm run db:indexes` | Create missing collections and indexes only |

Integration tests start a real MongoDB replica set, because transactions do not
exist on a standalone server. They use MongoDB 7.0 by default, since 8.x does not
start on Windows 10. CI is configured for 8.0.40. To test against another server:

```bash
TEST_MONGODB_URI="mongodb://127.0.0.1:27019/?directConnection=true" npm test
```

### Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `MONGODB_URI` | Yes | Replica set connection string that names a database |
| `AUTH_SECRET` | Yes | Encrypts session cookies; at least 32 characters |
| `AUTH_URL` | Outside Vercel | Public address of the app |
| `SEED_PASSWORD` | For `db:seed` | Password for every demo account; at least 12 characters |
| `OPENROUTER_API_KEY` | For the assistant | Without it the assistant is off and everything else works |
| `OPENROUTER_MODEL` | With the key | A model that supports tools, such as `z-ai/glm-5.3:free` |
| `OPENROUTER_FALLBACK_MODELS` | No | Up to 3 more models, separated by commas, tried when the first fails |

Variables are validated when the server starts. Messages name the variable but
never print its value.

## Documentation

- [Architecture](docs/architecture.md): layers, request flow, errors
- [Database](docs/database.md): collections, indexes, transactions, idempotency
- [Deployment](docs/deployment.md): Vercel, MongoDB Atlas, updates

## Key decisions

- **Order items live inside the order.** They are always read together and keep the
  price at the time of sale.
- **One warehouse per order.** No split shipments.
- **The session cookie holds only a session id.** The session, role and company are read
  from the database on every request, so signing out, deactivation and role changes apply
  at once. This costs two indexed lookups per request.
- **Another company's record gives 404, not 403.** A 403 would confirm that it exists.
- **An order leaves complete or not at all.** Packing needs an exact count of every product,
  so there are no part shipments and one order is one shipment.
- **Only admins cancel approved or packed orders.** Dispatched orders cannot be cancelled;
  goods that come back are recorded as a customer return.
- **Damaged units never go back on sale.** Cancelling an order asks how many of its units are
  damaged or missing, and removes those in the same step that releases the rest.
- **An order freezes when it is submitted.** Prices, GST rates and customer details are
  copied from the database, never taken from the browser. If a price changed since the draft
  was saved, submitting stops until someone saves the draft again and sees the new total.
- **GST is one line.** Each product has its own rate, 18% unless changed. There is no split
  into CGST, SGST and IGST.
- **One discount per order,** at most 50%, taken off before GST.
- **Rejected orders are final.** To change an order that is waiting, withdraw it to draft.
- **Admins may approve their own orders.** A small company may have only one admin. The
  history shows who did what.
- **Order value counts agreed orders.** It is the total, with GST, of approved, packed,
  dispatched and delivered orders. Drafts and submitted orders are shown apart as pending;
  rejected and cancelled orders count nowhere.
- **The warehouse does not see what orders are worth.** The server leaves out order amounts
  and the prices in orders for that role, in pages, the API and the assistant. Catalogue
  prices of products stay visible.
- **Run-out is a simple rate.** Days left = available stock ÷ average daily dispatches over the
  last 30 days. It is easy to check by hand, and does not know about seasons.
- **The assistant can only read.** It has nine fixed tools that call the same services as the
  pages, as the signed-in user. There is no tool that changes anything.
- **Low stock counts all warehouses together.** A product is low when its available stock
  in the whole company is at or below its reorder level.
- **The reason decides the direction.** People choose "Damaged" or "Goods received" and
  enter a positive number, so nobody can add stock while recording damage.
- **Stock history cannot be edited.** A mistake is corrected with another adjustment, and
  both stay visible.
- **Products are archived, not deleted.** Their stock and history remain.
- **Money is stored as whole paise.** No floating-point rounding.
- **Indexes are not built on connect.** Each cold start would otherwise repeat the work.
  Run `npm run db:indexes` (or `db:seed`) once on every new database: unique emails and
  other rules depend on it.

## Packages beyond the required stack

| Package | Why |
|---|---|
| `mongoose` | Schemas and a place to enforce company scoping on every query |
| `tsx` | Runs the TypeScript database scripts |
| `zod` | Server-side validation of input and environment variables |
| `tailwindcss`, `@tailwindcss/postcss`, `tw-animate-css` | Required by shadcn/ui components |
| `class-variance-authority`, `clsx`, `tailwind-merge` | Required by shadcn/ui components |
| `server-only` | Fails the build if server code reaches the browser |
| `vitest`, `mongodb-memory-server` | Tests against a real replica set |

Some versions are deliberately not the newest: Next.js 16.5 accepts only Sass 1.x,
and its lint configuration needs TypeScript below 6.1 and ESLint 9.

## Known gaps

- No part shipments, no stock transfer between warehouses, and no way to undo a dispatch. If a
  shipment comes back, record a customer return.
- Between finding a damaged unit and recording it, the system counts it as sellable. It is
  protected if it belongs to a reservation, and not if it is available stock.
- Many approvals of the same product at the same moment take turns. A request that has waited
  10 seconds gives up, changes nothing and asks the user to try again.
- Signing out ends the current session only. There is no "sign out everywhere" button yet;
  deactivating a user has that effect.
- Users cannot change or reset a password yet, and admins cannot add users.
- Login limits rely on `x-forwarded-for`. Vercel sets it reliably; another host must
  sit behind a proxy that overwrites it.
- The Content Security Policy does not restrict scripts. Doing so needs per-request
  nonces, which would stop pages from being served statically.
- After a connection is lost mid-transaction, the affected records can refuse writes for
  up to a minute. See "Lost connections" in [docs/database.md](docs/database.md).
- History is protected by the application. Someone with direct write access to the
  database could still change it; preventing that needs a database user limited to
  inserting into `stockmovements`.
- If an empty warehouse is deactivated in the same instant as a delivery to it, both can
  succeed. The stock is correct and visible, and the warehouse can be activated again.
- The assistant forgets the conversation when the page is left. Its answers are only as good
  as the chosen model; the figures it is given come from the database.
- Run-out does not subtract customer returns, and a product first sold this week looks slower
  than it is.
- "Today" is not over yet, so the last bar of the sales chart is usually low.
- Light theme only.

## Credits

The button component is adapted from [shadcn/ui](https://ui.shadcn.com) (MIT).
