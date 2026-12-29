# Godown

A multi-tenant retail operations suite: inventory and orders for companies that
supply retail stores, with one login, one database and one set of stock rules.

> **Status:** in progress. The table below is the source of truth for what works today.

| Area | Status |
|---|---|
| Project setup, database layer, error handling, CI configuration | Done |
| Sign-in, roles, company separation, team management | Done |
| Inventory | Not started |
| Orders | Not started |
| Stock reservation rules | Not started (design in [docs/database.md](docs/database.md)) |
| Dashboard | Not started |
| Brand page (Saanjh) | Not started |
| AI assistant | Not started |

## Setup

Requires Node.js 22 or newer. MongoDB does not need to be installed.

```bash
npm ci
cp .env.example .env.local   # then fill in AUTH_SECRET and SEED_PASSWORD
npm run db:dev      # terminal 1: local MongoDB replica set on port 27018
npm run db:seed     # terminal 2: demo companies and users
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

Running `npm run db:seed` again restores these accounts and signs them out. It deletes
nothing.

### Commands

| Command | Purpose |
|---|---|
| `npm run lint` | ESLint; warnings fail |
| `npm run typecheck` | Route types, then TypeScript |
| `npm test` | Unit and integration tests |
| `npm run build` | Production build; needs no secrets |
| `npm run db:seed` | Create indexes, demo companies and users |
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

Variables are validated when the server starts. Messages name the variable but
never print its value.

## Documentation

- [Architecture](docs/architecture.md): layers, request flow, errors
- [Database](docs/database.md): collections, indexes, transactions, idempotency

## Key decisions

- **Order items live inside the order.** They are always read together and keep the
  price at the time of sale.
- **One warehouse per order.** No split shipments.
- **The session cookie holds only a session id.** The session, role and company are read
  from the database on every request, so signing out, deactivation and role changes apply
  at once. This costs two indexed lookups per request.
- **Another company's record gives 404, not 403.** A 403 would confirm that it exists.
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

- Signing out ends the current session only. There is no "sign out everywhere" button yet;
  deactivating a user has that effect.
- Users cannot change or reset a password yet, and admins cannot add users.
- Login limits rely on `x-forwarded-for`. Vercel sets it reliably; another host must
  sit behind a proxy that overwrites it.
- The Content Security Policy does not restrict scripts. Doing so needs per-request
  nonces, which would stop pages from being served statically.
- After a connection is lost mid-transaction, the affected records can refuse writes for
  up to a minute. See "Lost connections" in [docs/database.md](docs/database.md).
- Light theme only.

## Credits

The button component is adapted from [shadcn/ui](https://ui.shadcn.com) (MIT).
