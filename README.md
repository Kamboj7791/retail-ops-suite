# Godown

A multi-tenant retail operations suite: inventory and orders for companies that
supply retail stores, with one login, one database and one set of stock rules.

> **Status:** project foundation only. The table below is the source of truth for
> what works today.

| Area | Status |
|---|---|
| Project setup, database layer, error handling, CI configuration | Done |
| Sign-in, roles, company separation | Not started |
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
cp .env.example .env.local
npm run db:dev      # terminal 1: local MongoDB replica set on port 27018
npm run dev         # terminal 2: http://localhost:3000
```

`GET /api/v1/health` answers `{"status":"ok"}` when the app can reach the database.

### Commands

| Command | Purpose |
|---|---|
| `npm run lint` | ESLint; warnings fail |
| `npm run typecheck` | Route types, then TypeScript |
| `npm test` | Unit and integration tests |
| `npm run build` | Production build; needs no secrets |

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

Variables are validated when the server starts. Messages name the variable but
never print its value.

## Documentation

- [Architecture](docs/architecture.md): layers, request flow, errors
- [Database](docs/database.md): collections, indexes, transactions, idempotency

## Key decisions

- **Order items live inside the order.** They are always read together and keep the
  price at the time of sale.
- **One warehouse per order.** No split shipments.
- **Money is stored as whole paise.** No floating-point rounding.
- **Indexes are not built on connect.** Each cold start would otherwise repeat the work.

## Packages beyond the required stack

| Package | Why |
|---|---|
| `mongoose` | Schemas and a place to enforce company scoping on every query |
| `zod` | Server-side validation of input and environment variables |
| `tailwindcss`, `@tailwindcss/postcss`, `tw-animate-css` | Required by shadcn/ui components |
| `class-variance-authority`, `clsx`, `tailwind-merge` | Required by shadcn/ui components |
| `server-only` | Fails the build if server code reaches the browser |
| `vitest`, `mongodb-memory-server` | Tests against a real replica set |

Some versions are deliberately not the newest: Next.js 16.5 accepts only Sass 1.x,
and its lint configuration needs TypeScript below 6.1 and ESLint 9.

## Known gaps

- The Content Security Policy does not restrict scripts. Doing so needs per-request
  nonces, which would stop pages from being served statically.
- After a connection is lost mid-transaction, the affected records can refuse writes for
  up to a minute. See "Lost connections" in [docs/database.md](docs/database.md).
- Light theme only.

## Credits

The button component is adapted from [shadcn/ui](https://ui.shadcn.com) (MIT).
