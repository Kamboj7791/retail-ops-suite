# Architecture

Items marked *(planned)* are agreed design, not yet in the code.

```mermaid
flowchart TD
  Browser --> Brand["Brand page, static (planned)"]
  Browser --> Pages["Suite pages: Server Components (planned)"]
  Browser --> API["/api/v1 route handlers"]
  Pages --> Ctx["Request context: user, company, role (planned)"]
  API --> Ctx
  Ctx --> Services["Services: every business rule (planned)"]
  Chat["Assistant tools, read-only (planned)"] --> Services
  API --> Chat
  Chat <--> OpenRouter
  Services --> Tx["withTransaction"]
  Services --> Models["Company-scoped models (planned)"]
  Tx --> Mongo[(MongoDB replica set)]
  Models --> Mongo
```

## Folders

| Path | Contents |
|---|---|
| `src/app` | Pages and thin route handlers; no business rules |
| `src/server/db` | Connection and transactions |
| `src/server/errors` | `AppError` and the mapping from any thrown value |
| `src/server/http` | Route wrapper and request body parsing |
| `src/server/modules` | *(planned)* One folder per domain: service and schemas |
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

## Authentication and authorisation *(planned)*

- Auth.js credentials login. Passwords are hashed with scrypt and a random salt per user.
- Failed logins are counted per account and per IP address in MongoDB, because
  serverless instances share no memory.
- The session is a signed, encrypted JWT in an `HttpOnly`, `SameSite=Lax` cookie, and
  `Secure` in production.
- The cookie identifies the user; it does not grant permissions. Each request loads
  the user and rejects the session if they are inactive or `sessionVersion` differs.
  Deactivating a user or changing their role therefore applies on the next request.
- State-changing requests must come from the application's own origin.

## Assistant *(planned)*

The model chooses from a fixed list of read-only tools. It never supplies a query, a
collection name or a company. Each tool checks the user's role, validates its
arguments, calls a normal service with the user's own context and caps its results.
A tool the role may not use is not offered to the model, and is refused if called.
