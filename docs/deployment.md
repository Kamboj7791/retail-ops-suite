# Deployment

The app runs on Vercel with MongoDB Atlas. No step here has to change or delete an existing
database: use a new cluster, or at least a new database name.

Never put a real value in the repository, an issue, a commit or a chat. Enter it in Vercel's
settings, or in a terminal on your own computer.

## 1. MongoDB Atlas

1. Create a project and a cluster in Mumbai (`ap-south-1`). `vercel.json` places the app in
   Vercel's Mumbai region, `bom1`, so that queries do not cross continents. If you choose
   another region, change both.
2. Create two database users, each limited to the database `godown`:

   | User | Rights | Used by |
   |---|---|---|
   | `godown-setup` | `readWrite` and `dbAdmin` | The commands in step 2, from your computer |
   | `godown-app` | `readWrite` | The app on Vercel |

   The app user cannot remove the rule that stock is never below zero. Setup needs `dbAdmin`
   to add that rule.
3. Allow network access. Vercel has no fixed addresses on its standard plans, so the list has to
   contain `0.0.0.0/0`. Anyone can then reach the login, so give both users long generated
   passwords.
4. Copy the connection string and add the database name after the host:
   `mongodb+srv://USER:PASSWORD@HOST/godown?retryWrites=true&w=majority`

## 2. Prepare the database

Run this on your own computer in a new terminal. Values set this way take priority over
`.env.local` and are gone when the terminal is closed. In PowerShell:

```powershell
$env:MONGODB_URI = Read-Host "Connection string of godown-setup"
$env:AUTH_SECRET = Read-Host "AUTH_SECRET"
$env:SEED_PASSWORD = Read-Host "Password for the demo accounts"
npm run db:seed
```

`db:seed` creates the collections and indexes, then the demo data. For a database without demo
data run `npm run db:indexes` instead. Both can be repeated safely and delete nothing.

Seed on the day of the demonstration. Dates count back from the day it runs, so older
data makes "the last 30 days" look empty. To renew it, use a new database name.

## 3. Vercel

1. Import the GitHub repository. Next.js is recognised; keep the default build settings and
   choose Node.js 22 or newer.
2. Add the environment variables for *Production*, marked as sensitive:

   | Variable | Value |
   |---|---|
   | `MONGODB_URI` | Connection string of `godown-app` |
   | `AUTH_SECRET` | A new random value, not the one from `.env.local` |
   | `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` | Optional; without them the assistant is off |
   | `OPENROUTER_FALLBACK_MODELS` | Optional |

   Leave out `AUTH_URL`, which Vercel provides, and `SEED_PASSWORD`, which only the seed uses.
   Give *Preview* deployments their own database or no variables at all: a preview that
   shares the production database changes real records.
3. Deploy. A missing or wrong variable stops the server, and the log names the variable
   without showing its value.

## 4. Check

- Open `/` and `/saanjh`, and share a link to each in a chat to see the preview image. Its address
  comes from Vercel's production domain, so previews only work on the live site.
- `GET /api/v1/health` answers `{"status":"ok"}`.
- Sign in as each of the three roles. The warehouse account sees no order amounts.
- Create, submit, approve, pack, dispatch and deliver one order.
- Ask the assistant which products are running low and compare with the home page.
- Open an order of one company while signed in to the other: it must not be found.

## Updating

1. Take a backup if the data matters. The free Atlas tier has none: use `mongodump`.
2. Run `npm run db:indexes` as `godown-setup`. It only adds, so the running version is not
   affected.
3. Deploy.
4. Only when coming from a version without stock reservations: run `npm run db:reconcile`, and
   `npm run db:seed` once for products without a GST rate.

To go back, promote the previous deployment in Vercel. Extra indexes and collections do not
disturb older versions.

## The assistant's costs

A question usually needs two requests to OpenRouter, and at most five. Free models allow 20 requests a minute
and 50 a day, or 1,000 a day once the account has bought $10 of credit (December 2026). Without
credit that is about 25 questions a day for everyone together. Set a spending limit on
the key. Providers of free models may keep what is sent to them, so use them with
fictional data only.
